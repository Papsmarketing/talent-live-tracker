import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { createServiceClient } from "@/lib/supabase/server";
import { jam, keISO, rupiah, addDays, tanggalPendek } from "@/lib/time";
import { resolveRange } from "@/lib/range";
import { Notice } from "@/components/Notice";
import { sinkronMarketplace, unggahPesanan } from "../actions";

export const maxDuration = 60;

type Order = { platform: string; order_id: string; status: string; total: number; ordered_at: string; items: { name: string; qty: number }[] };
const BATAL = /unpaid|cancel|batal|belum (di)?bayar/i; // status API dan file ekspor yang bukan penjualan
const NAMA: Record<string, string> = { shopee: "Shopee", tiktok: "TikTok Shop" };

export default async function AdminMarketplace({ searchParams }: { searchParams: Promise<{ m?: string; ok?: string; e?: string; n?: string; x?: string }> }) {
  await requireAdmin(); // wajib sebelum memakai service role
  const sp = await searchParams;
  const r = resolveRange({ m: sp.m });
  const db = createServiceClient();
  const { data: shops, error: errShops } = await db.from("marketplace_shops").select("platform, shop_id, name"); // token tidak pernah diambil

  if (errShops) {
    return (
      <>
        <div className="page-head"><div><h1>Marketplace</h1><p>Belum siap.</p></div></div>
        <Notice e={`Data marketplace belum bisa dibaca. Pastikan docs/marketplace.sql sudah dijalankan. (${errShops.message})`} />
      </>
    );
  }

  let orders: Order[] = [];
  let gagal = sp.e;
  // Supabase membatasi 1000 baris per permintaan.
  for (let i = 0; ; i += 1000) {
    const { data, error } = await db.from("marketplace_orders").select("platform, order_id, status, total, ordered_at, items")
      .gte("ordered_at", keISO(r.start, "00:00")).lt("ordered_at", keISO(addDays(r.end, 1), "00:00"))
      .order("ordered_at", { ascending: false }).order("order_id").range(i, i + 999);
    if (error) { gagal = error.message; break; }
    orders.push(...(data as Order[]));
    if (data.length < 1000) break;
  }

  // Pesanan yang sama bisa datang dari upload dan dari API: hitung sekali.
  orders = [...new Map(orders.map((o) => [`${o.platform}-${o.order_id}`, o])).values()];

  const terjual = orders.filter((o) => !BATAL.test(o.status));
  const revenue = terjual.reduce((a, o) => a + Number(o.total), 0);
  const produk = new Map<string, number>();
  terjual.forEach((o) => o.items.forEach((i) => produk.set(i.name, (produk.get(i.name) ?? 0) + i.qty)));
  const laris = [...produk].sort((a, b) => b[1] - a[1]);
  const barang = laris.reduce((a, [, q]) => a + q, 0);

  return (
    <>
      <div className="page-head">
        <div><h1>Marketplace</h1><p>Penjualan Shopee dan TikTok Shop, {r.label}.</p></div>
        <span className="sticker">{rupiah(revenue)}</span>
      </div>
      <Notice ok={sp.ok} e={gagal} />
      {sp.n && !gagal && (
        <div className="notice notice-ok" role="status">
          {Number(sp.n)} pesanan tersimpan.{Number(sp.x) > 0 && ` ${Number(sp.x)} baris dilewati karena tidak lengkap.`}
        </div>
      )}

      <section className="panel" style={{ marginBottom: 20 }}>
        <h2>Upload pesanan</h2>
        <form action={unggahPesanan} className="row">
          <select name="platform" required aria-label="Platform" style={{ width: "auto" }}>
            <option value="shopee">Shopee</option>
            <option value="tiktok">TikTok Shop</option>
          </select>
          <input type="file" name="file" accept=".xlsx,.csv" required aria-label="File ekspor pesanan" style={{ width: "auto" }} />
          <button className="btn btn-sm" type="submit">Upload</button>
        </form>
        <p className="metric-note">File ekspor pesanan dari Seller Centre (.xlsx atau .csv, maksimal 4 MB). Data pembeli tidak disimpan. Aman diunggah ulang.</p>
      </section>

      <div className="panel" style={{ marginBottom: 20 }}>
        <div className="row">
          <Link className="btn btn-ghost btn-sm" href={`/admin/marketplace?m=${r.prev}`}>Bulan sebelumnya</Link>
          <Link className="btn btn-ghost btn-sm" href="/admin/marketplace">Bulan ini</Link>
          <Link className="btn btn-ghost btn-sm" href={`/admin/marketplace?m=${r.next}`}>Bulan berikutnya</Link>
          <span className="spacer" />
          <form action={sinkronMarketplace}><button className="btn btn-sm" type="submit">Sinkronkan sekarang</button></form>
        </div>
        <div className="row" style={{ marginTop: 12 }}>
          {/* <a> biasa, bukan Link: rute OAuth tidak boleh di-prefetch */}
          <a className="btn btn-sm" href="/api/marketplace/shopee/connect">Hubungkan toko Shopee</a>
          <a className="btn btn-sm" href="/api/marketplace/tiktok/connect">Hubungkan toko TikTok</a>
          <span className="small muted">
            {shops.length ? `Terhubung: ${shops.map((s) => `${NAMA[s.platform]} ${s.name ?? s.shop_id}`).join(", ")}` : "Belum ada toko terhubung."}
          </span>
        </div>
      </div>

      <div className="stats" style={{ marginBottom: 20 }}>
        <div className="stat"><strong>{rupiah(revenue)}</strong><span>Nilai pesanan</span></div>
        <div className="stat"><strong>{terjual.length}</strong><span>Pesanan</span></div>
        <div className="stat"><strong>{barang}</strong><span>Barang terjual</span></div>
        <div className="stat"><strong>{orders.length - terjual.length}</strong><span>Batal / belum bayar</span></div>
      </div>

      <section className="panel flush" style={{ marginBottom: 20 }}>
        <div className="band lime"><h2>Produk terlaris</h2></div>
        {laris.length === 0 ? <div className="empty"><strong>Belum ada data</strong>Tidak ada penjualan di bulan ini.</div> : (
          <div className="table-wrap" style={{ padding: "0 20px 14px" }}><table>
            <thead><tr><th>Produk</th><th className="num">Terjual</th></tr></thead>
            <tbody>{laris.slice(0, 50).map(([name, qty]) => <tr key={name}><td>{name}</td><td className="num">{qty}</td></tr>)}</tbody>
          </table></div>
        )}
      </section>

      {orders.length > 0 && (
        <section className="panel flush">
          <div className="band sky"><h2>Pesanan terbaru</h2><span className="small">maksimal 50</span></div>
          <div className="table-wrap" style={{ padding: "0 20px 14px" }}><table>
            <thead><tr><th>Waktu</th><th>Toko</th><th>Barang</th><th>Status</th><th className="num">Nilai</th></tr></thead>
            <tbody>
              {orders.slice(0, 50).map((o) => (
                <tr key={`${o.platform}-${o.order_id}`}>
                  <td>{tanggalPendek(o.ordered_at)} {jam(o.ordered_at)}</td>
                  <td>{NAMA[o.platform]}</td>
                  <td>{o.items.map((i) => `${i.name} ×${i.qty}`).join(", ")}</td>
                  <td>{o.status}</td>
                  <td className="num">{rupiah(o.total)}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        </section>
      )}
    </>
  );
}
