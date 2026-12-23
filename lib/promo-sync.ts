import { createServiceClient } from "@/lib/supabase/server";
import { addDays, hariIni } from "@/lib/time";

type Trx = { customer_id: number; nominal: number; paid_date: string; promo_codes: string[] | null; is_claim_coupon: boolean };
type Body = { code: number; message: string; data: Trx[]; meta?: { last_page: number } };

/**
 * Tarik transaksi sukses dari API Markaz, jumlahkan per kode talent per hari bayar, simpan ke promo_sales_daily.
 * Data pelanggan hanya lewat di memori, tidak disimpan. Aman diulang. Rentang maksimal 31 hari (batas Markaz).
 */
export async function sinkronPromo(start = addDays(hariIni(), -6), end = hariIni()) {
  const db = createServiceClient();
  const { data: run } = await db.from("sync_runs")
    .insert({ kind: "centil_promo", params: { via: "markaz", range: `${start}..${end}` } }).select("id").single();
  const selesai = (v: Record<string, unknown>) =>
    run ? db.from("sync_runs").update({ finished_at: new Date().toISOString(), ...v }).eq("id", run.id) : null;

  try {
    const key = process.env.MARKAZ_API_KEY_KODEPROMO;
    if (!key) throw new Error("MARKAZ_API_KEY_KODEPROMO belum diisi di environment Vercel.");
    const { data: codes, error: e1 } = await db.from("promo_codes").select("code, centil_source_id").eq("is_active", true);
    const { data: lama, error: e2 } = await db.from("promo_sales_daily")
      .select("centil_source_id, code, sale_date").gte("sale_date", start).lte("sale_date", end);
    if (e1 || e2) throw new Error((e1 ?? e2)!.message);

    const milik = new Set((codes ?? []).map((c) => `${c.centil_source_id}|${c.code}`));
    // Baris lama dimulai dari nol, supaya transaksi yang di-refund ikut berkurang.
    const agg = new Map<string, { trx: number; buyers: Set<number>; revenue: number }>();
    const slot = (k: string) => agg.get(k) ?? agg.set(k, { trx: 0, buyers: new Set(), revenue: 0 }).get(k)!;
    (lama ?? []).forEach((r) => {
      if (milik.has(`${r.centil_source_id}|${r.code}`)) slot(`${r.centil_source_id}|${r.code}|${r.sale_date}`);
    });

    // Satu per satu: Markaz meminta tidak paralel.
    for (const platform of new Set((codes ?? []).map((c) => c.centil_source_id))) {
      for (let page = 1, last = 1; page <= last; page++) {
        const q = new URLSearchParams({ platform, start_date: start, end_date: end, date_by: "paid", status: "1", per_page: "1000", page: String(page) });
        const res = await fetch(`https://markaz.cerehub.id/api/transaction?${q}`, {
          headers: { Authorization: key, Accept: "application/json" }, cache: "no-store",
        });
        const body = (await res.json().catch(() => null)) as Body | null;
        if (!res.ok || body?.code !== 200) throw new Error(`Markaz (${platform}): ${body?.message ?? `HTTP ${res.status}`}`);
        last = body.meta?.last_page ?? 1;
        for (const t of body.data) {
          if (t.is_claim_coupon) continue;
          for (const code of new Set((t.promo_codes ?? []).map((c) => c.toUpperCase()))) {
            if (!milik.has(`${platform}|${code}`)) continue;
            const a = slot(`${platform}|${code}|${t.paid_date.slice(0, 10)}`);
            a.trx += 1; a.buyers.add(t.customer_id); a.revenue += t.nominal;
          }
        }
      }
    }

    const rows = [...agg].map(([k, a]) => {
      const [centil_source_id, code, sale_date] = k.split("|");
      return { centil_source_id, code, sale_date, trx_success: a.trx, buyers_unique: a.buyers.size, revenue_idr: a.revenue, synced_at: new Date().toISOString() };
    });
    if (rows.length) {
      const { error } = await db.from("promo_sales_daily").upsert(rows, { onConflict: "centil_source_id,code,sale_date" });
      if (error) throw new Error(error.message);
    }
    await selesai({ status: "success", rows: rows.length });
    return rows.length;
  } catch (e) {
    await selesai({ status: "failed", error: (e as Error).message });
    throw e;
  }
}
