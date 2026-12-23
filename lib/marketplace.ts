import { createServiceClient } from "@/lib/supabase/server";
import { signShopee, signTikTok } from "@/lib/marketplace-sign";

/** Pesanan & produk Shopee + TikTok Shop. Hanya membaca; data pembeli tidak disimpan. HANYA untuk server. */

export type Platform = "shopee" | "tiktok";
type Shop = { platform: Platform; shop_id: string; cipher: string | null; access_token: string; refresh_token: string; expires_at: string };
type Json = Record<string, any>;

const MAX_PAGES = 100; // shortcut: batas 100 halaman per toko, naikkan atau simpan kursor bila terlampaui

function env(name: string) {
  const v = process.env[name];
  if (!v) throw new Error(`${name} belum diisi di environment.`);
  return v;
}
const now = () => Math.floor(Date.now() / 1000);
const iso = (unix: number) => new Date(unix * 1000).toISOString();

async function json(res: Response, label: string): Promise<Json> {
  const body = (await res.json().catch(() => null)) as Json | null;
  // Shopee: error = "" bila sukses. TikTok: code = 0 bila sukses.
  if (!res.ok || !body || body.error || (body.code ?? 0) !== 0) {
    throw new Error(`${label}: ${body?.message || body?.error || `HTTP ${res.status}`}`);
  }
  return body;
}

// ---------------------------------------------------------------- Shopee
const shopeeHost = () => process.env.SHOPEE_HOST || "https://partner.shopeemobile.com";

function shopeeUrl(path: string, shop?: { access_token: string; shop_id: string }, params: Record<string, string> = {}) {
  const partnerId = env("SHOPEE_PARTNER_ID");
  const ts = now();
  const q = new URLSearchParams({
    ...params,
    partner_id: partnerId,
    timestamp: String(ts),
    sign: signShopee(env("SHOPEE_PARTNER_KEY"), partnerId, path, ts, shop?.access_token, shop?.shop_id),
  });
  if (shop) { q.set("access_token", shop.access_token); q.set("shop_id", shop.shop_id); }
  return `${shopeeHost()}${path}?${q}`;
}

async function shopeeGet(shop: Shop, path: string, params: Record<string, string>) {
  return (await json(await fetch(shopeeUrl(path, shop, params), { cache: "no-store" }), `Shopee ${path}`)).response as Json;
}

async function shopeeToken(path: string, payload: Json) {
  const res = await fetch(shopeeUrl(path), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...payload, partner_id: Number(env("SHOPEE_PARTNER_ID")) }),
    cache: "no-store",
  });
  const t = await json(res, "Shopee token");
  return { access_token: t.access_token as string, refresh_token: t.refresh_token as string, expires_at: iso(now() + t.expire_in) };
}

// ---------------------------------------------------------------- TikTok Shop
async function tiktok(accessToken: string, path: string, params: Record<string, string> = {}, payload?: Json) {
  const query: Record<string, string> = { ...params, app_key: env("TIKTOK_APP_KEY"), timestamp: String(now()) };
  const body = payload ? JSON.stringify(payload) : undefined;
  query.sign = signTikTok(env("TIKTOK_APP_SECRET"), path, query, body);
  const res = await fetch(`https://open-api.tiktokglobalshop.com${path}?${new URLSearchParams(query)}`, {
    method: body ? "POST" : "GET",
    headers: { "Content-Type": "application/json", "x-tts-access-token": accessToken },
    body,
    cache: "no-store",
  });
  return (await json(res, `TikTok ${path}`)).data as Json;
}

async function tiktokToken(path: "get" | "refresh", params: Record<string, string>) {
  const q = new URLSearchParams({ ...params, app_key: env("TIKTOK_APP_KEY"), app_secret: env("TIKTOK_APP_SECRET") });
  const t = (await json(await fetch(`https://auth.tiktok-shops.com/api/v2/token/${path}?${q}`, { cache: "no-store" }), "TikTok token")).data;
  return { access_token: t.access_token as string, refresh_token: t.refresh_token as string, expires_at: iso(t.access_token_expire_in) };
}

// ---------------------------------------------------------------- hubungkan toko
export function authorizeUrl(platform: Platform, origin: string, state: string) {
  if (platform === "tiktok") {
    return `https://services.tiktokshop.com/open/authorize?${new URLSearchParams({ service_id: env("TIKTOK_SERVICE_ID"), state })}`;
  }
  return shopeeUrl("/api/v2/shop/auth_partner", undefined, { redirect: `${origin}/api/marketplace/shopee/callback?state=${state}` });
}

async function save(rows: Json[]) {
  const { error } = await createServiceClient().from("marketplace_shops").upsert(rows, { onConflict: "platform,shop_id" });
  if (error) throw new Error(error.message);
}

export async function connectShop(platform: Platform, q: URLSearchParams) {
  const code = q.get("code");
  if (!code) throw new Error("Parameter code tidak ada.");
  if (platform === "shopee") {
    const shopId = q.get("shop_id") ?? "";
    if (!/^\d+$/.test(shopId)) throw new Error("Parameter shop_id tidak ada.");
    const token = await shopeeToken("/api/v2/auth/token/get", { code, shop_id: Number(shopId) });
    return save([{ platform, shop_id: shopId, ...token }]);
  }
  const token = await tiktokToken("get", { auth_code: code, grant_type: "authorized_code" });
  const { shops } = await tiktok(token.access_token, "/authorization/202309/shops");
  return save((shops as Json[]).map((s) => ({ platform, shop_id: s.id, name: s.name, cipher: s.cipher, ...token })));
}

/** Perbarui token bila sisa umurnya < 5 menit. */
async function fresh(shop: Shop): Promise<Shop> {
  if (Date.parse(shop.expires_at) - Date.now() > 5 * 60_000) return shop;
  const token = shop.platform === "shopee"
    ? await shopeeToken("/api/v2/auth/access_token/get", { refresh_token: shop.refresh_token, shop_id: Number(shop.shop_id) })
    : await tiktokToken("refresh", { refresh_token: shop.refresh_token, grant_type: "refresh_token" });
  const next = { ...shop, ...token };
  await save([next]);
  return next;
}

// ---------------------------------------------------------------- sinkron
type Item = { name: string; qty: number };
type Order = { items: Item[]; order_id: string; status: string; total: number; currency: string; ordered_at: string };
type Product = { product_id: string; name: string; status: string };

async function upsert(table: "marketplace_orders" | "marketplace_products", key: string, shop: Shop, rows: (Order | Product)[]) {
  if (!rows.length) return 0;
  const synced_at = new Date().toISOString();
  const { error } = await createServiceClient().from(table)
    .upsert(rows.map((r) => ({ ...r, platform: shop.platform, shop_id: shop.shop_id, synced_at })), { onConflict: `platform,shop_id,${key}` });
  if (error) throw new Error(error.message);
  return rows.length;
}

async function syncShopee(shop: Shop, days: number) {
  let orders = 0, products = 0;
  const to = now();
  for (let page = 0, cursor = "", more = true; more && page < MAX_PAGES; page++) {
    const list = await shopeeGet(shop, "/api/v2/order/get_order_list", {
      time_range_field: "update_time", time_from: String(to - days * 86400), time_to: String(to), page_size: "50", cursor,
    });
    const ids = (list.order_list as Json[]).map((o) => o.order_sn).join(",");
    if (ids) {
      const d = await shopeeGet(shop, "/api/v2/order/get_order_detail", { order_sn_list: ids, response_optional_fields: "total_amount,item_list" });
      orders += await upsert("marketplace_orders", "order_id", shop, (d.order_list as Json[]).map((o) => ({
        order_id: o.order_sn, status: o.order_status, total: Number(o.total_amount), currency: o.currency, ordered_at: iso(o.create_time),
        items: ((o.item_list ?? []) as Json[]).map((i) => ({ name: i.item_name, qty: Number(i.model_quantity_purchased) })),
      })));
    }
    more = list.more; cursor = list.next_cursor;
  }
  for (let page = 0, offset = 0, more = true; more && page < MAX_PAGES; page++) {
    const list = await shopeeGet(shop, "/api/v2/product/get_item_list", { offset: String(offset), page_size: "50", item_status: "NORMAL" });
    const ids = ((list.item ?? []) as Json[]).map((i) => i.item_id).join(",");
    if (ids) {
      const d = await shopeeGet(shop, "/api/v2/product/get_item_base_info", { item_id_list: ids });
      products += await upsert("marketplace_products", "product_id", shop, (d.item_list as Json[]).map((i) => ({
        product_id: String(i.item_id), name: i.item_name, status: i.item_status,
      })));
    }
    more = list.has_next_page; offset = list.next_offset;
  }
  return { orders, products };
}

async function syncTikTok(shop: Shop, days: number) {
  const each = async (path: string, payload: Json, onPage: (d: Json) => Promise<void>) => {
    let token = "";
    for (let page = 0; page < MAX_PAGES; page++) {
      const d = await tiktok(shop.access_token, path, { shop_cipher: shop.cipher!, page_size: "50", ...(token && { page_token: token }) }, payload);
      await onPage(d);
      token = d.next_page_token;
      if (!token) break;
    }
  };
  let orders = 0, products = 0;
  await each("/order/202309/orders/search", { update_time_ge: now() - days * 86400 }, async (d) => {
    orders += await upsert("marketplace_orders", "order_id", shop, ((d.orders ?? []) as Json[]).map((o) => ({
      order_id: o.id, status: o.status, total: Number(o.payment?.total_amount ?? 0), currency: o.payment?.currency ?? "IDR", ordered_at: iso(o.create_time),
      items: ((o.line_items ?? []) as Json[]).map((i) => ({ name: i.product_name, qty: 1 })), // TikTok: satu baris = satu barang
    })));
  });
  await each("/product/202502/products/search", {}, async (d) => {
    products += await upsert("marketplace_products", "product_id", shop, ((d.products ?? []) as Json[]).map((p) => ({
      product_id: p.id, name: p.title, status: p.status,
    })));
  });
  return { orders, products };
}

/** Sinkron semua toko: pesanan yang berubah `days` hari terakhir (Shopee maksimal 15). Toko gagal tidak menghentikan yang lain. */
export async function syncMarketplace(days = 3) {
  const { data, error } = await createServiceClient().from("marketplace_shops").select("*");
  if (error) throw new Error(error.message);
  const results: Json[] = [];
  for (const row of data as Shop[]) {
    const id = { platform: row.platform, shop_id: row.shop_id };
    try {
      const shop = await fresh(row);
      results.push({ ...id, ...(await (shop.platform === "shopee" ? syncShopee(shop, days) : syncTikTok(shop, days))) });
    } catch (e) {
      console.error(id, (e as Error).message);
      results.push({ ...id, error: (e as Error).message });
    }
  }
  return results;
}
