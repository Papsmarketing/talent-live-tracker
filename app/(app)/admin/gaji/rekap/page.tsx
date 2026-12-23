// Rekap untuk lampiran pembayaran: absensi + data live per talent, dicetak ke PDF lewat browser.
import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { jam, menitKeJam, rupiah, tanggalPendek } from "@/lib/time";
import { resolvePeriod } from "@/lib/period";
import { attribute, sumBy, type PromoCode, type PromoDaily } from "@/lib/promo";
import { STATUS_LABEL, type AttRow } from "@/components/AttendanceTable";
import { PrintButton } from "@/components/PrintButton";
import type { SlotPay } from "@/components/SlotPayList";

type Sesi = {
  id: string; talent_id: string | null; session_date: string; started_at: string | null; duration_minutes: number | null;
  account_code: string; total_views: number | null; unique_viewers: number | null; peak_concurrent: number | null;
};

export default async function RekapBayar({ searchParams }: { searchParams: Promise<{ from?: string; to?: string; p?: string }> }) {
  await requireAdmin();
  const period = await resolvePeriod(await searchParams);
  const supabase = await createClient();
  const [{ data: att }, { data: live }, { data: pay }, { data: talents }, { data: accounts }, { data: codes }, { data: daily }, { data: last }] = await Promise.all([
    supabase.from("v_attendance").select("*").gte("slot_date", period.start).lte("slot_date", period.end).order("start_at"),
    supabase.from("live_sessions")
      .select("id, talent_id, session_date, started_at, duration_minutes, account_code, total_views, unique_viewers, peak_concurrent")
      .gte("session_date", period.start).lte("session_date", period.end).order("session_date").order("started_at"),
    supabase.from("v_slot_pay").select("*").gte("slot_date", period.start).lte("slot_date", period.end),
    supabase.from("talents").select("id, nickname, full_name").order("nickname"),
    supabase.from("live_accounts").select("code, name"),
    supabase.from("promo_codes").select("code, talent_id, account_code, centil_source_id, valid_from, valid_to, is_active"),
    supabase.from("promo_sales_daily").select("centil_source_id, code, sale_date, trx_success, buyers_unique, revenue_idr").gte("sale_date", period.start).lte("sale_date", period.end),
    supabase.from("promo_sales_daily").select("sale_date").order("sale_date", { ascending: false }).limit(1),
  ]);
  const accName = new Map((accounts ?? []).map((a) => [a.code, a.name]));
  const slots = ((att ?? []) as AttRow[]).filter((r) => r.state !== "terjadwal");
  const sesi = (live ?? []) as Sesi[];
  const bayar = (pay ?? []) as SlotPay[];

  const promo = attribute((daily ?? []) as PromoDaily[], (codes ?? []) as PromoCode[]);
  const dataSampai = last?.[0]?.sale_date as string | undefined;

  const list = (talents ?? []).map((t) => {
    const a = slots.filter((r) => r.talent_id === t.id);
    const l = sesi.filter((r) => r.talent_id === t.id);
    const p = bayar.filter((r) => r.talent_id === t.id);
    const k = promo.filter((r) => r.talent_id === t.id);
    return {
      ...t, a, l, p,
      kode: sumBy(k, (x) => x.code).sort((x, y) => y.revenue - x.revenue),
      trx: k.reduce((n, r) => n + r.trx_success, 0),
      jual: k.reduce((n, r) => n + r.revenue, 0),
      jam: p.reduce((n, r) => n + Number(r.jam_sesi), 0),
      gaji: p.reduce((n, r) => n + Number(r.amount), 0),
      menit: l.reduce((n, r) => n + (r.duration_minutes ?? 0), 0),
      hitung: (s: string) => a.filter((r) => r.state === s).length,
    };
  }).filter((t) => t.a.length + t.l.length + t.p.length + t.kode.length > 0);

  const total = list.reduce((n, t) => ({ jam: n.jam + t.jam, gaji: n.gaji + t.gaji, menit: n.menit + t.menit }), { jam: 0, gaji: 0, menit: 0 });
  const angka = (n: number | null) => (n === null ? "-" : n.toLocaleString("id-ID"));

  return (
    <div className="rekap">
      <div className="row no-print" style={{ marginBottom: 16 }}>
        <Link className="btn btn-ghost" href={`/admin/gaji?from=${period.start}&to=${period.end}`}>Kembali</Link>
        <PrintButton />
        <span className="small muted">Di jendela cetak, pilih tujuan &quot;Simpan sebagai PDF&quot;.</span>
      </div>

      <section className="panel">
        <h1>Rekap absensi dan data live</h1>
        <p>Periode {period.label}</p>
        <div className="table-wrap"><table>
          <thead><tr><th>Talent</th><th className="num">Hadir</th><th className="num">Izin</th><th className="num">Tidak hadir</th><th className="num">Durasi live</th><th className="num">Jam dibayar</th><th className="num">Pembayaran</th><th className="num">Transaksi kode</th><th className="num">Penjualan kode</th></tr></thead>
          <tbody>
            {list.map((t) => (
              <tr key={t.id}><td>{t.full_name || t.nickname}</td><td className="num">{t.hitung("hadir")}</td><td className="num">{t.hitung("izin")}</td><td className="num">{t.hitung("alpha")}</td><td className="num">{menitKeJam(t.menit)}</td><td className="num">{t.jam}</td><td className="num">{rupiah(t.gaji)}</td><td className="num">{angka(t.trx)}</td><td className="num">{rupiah(t.jual)}</td></tr>
            ))}
            <tr><td><strong>Total</strong></td><td /><td /><td /><td className="num"><strong>{menitKeJam(total.menit)}</strong></td><td className="num"><strong>{total.jam}</strong></td><td className="num"><strong>{rupiah(total.gaji)}</strong></td><td className="num"><strong>{angka(list.reduce((n, t) => n + t.trx, 0))}</strong></td><td className="num"><strong>{rupiah(list.reduce((n, t) => n + t.jual, 0))}</strong></td></tr>
          </tbody>
        </table></div>
        <p className="small muted">Penjualan kode promo adalah nilai transaksi sukses dari Centil, bukan bagian dari pembayaran.{dataSampai && dataSampai < period.end ? ` Data penjualan baru sampai ${tanggalPendek(dataSampai)}.` : ""} Satu transaksi bisa memakai lebih dari satu kode, jadi total bisa sedikit lebih besar.</p>
        {list.length === 0 && <p className="muted">Tidak ada data di rentang ini.</p>}
      </section>

      {list.map((t) => (
        <section key={t.id} className="panel rekap-talent" style={{ marginTop: 20 }}>
          <h2>{t.full_name || t.nickname}</h2>
          <p>Periode {period.label}. Hadir {t.hitung("hadir")}, izin {t.hitung("izin")}, tidak hadir {t.hitung("alpha")}. Dibayar {t.jam} jam, {rupiah(t.gaji)}.</p>

          <h3>Absensi</h3>
          <div className="table-wrap"><table>
            <thead><tr><th>Tanggal</th><th>Slot</th><th>Status</th><th>Absen</th><th>Keterangan</th></tr></thead>
            <tbody>{t.a.map((r) => (
              <tr key={r.slot_id}>
                <td>{tanggalPendek(r.slot_date)}</td><td>{jam(r.start_at)}–{jam(r.end_at)}</td>
                <td>{STATUS_LABEL[r.state] ?? r.state}</td><td>{r.jam_absen ?? "-"}</td><td>{r.override_note ?? ""}</td>
              </tr>
            ))}</tbody>
          </table></div>

          <h3>Data live ({t.l.length} sesi, {menitKeJam(t.menit)})</h3>
          <div className="table-wrap"><table>
            <thead><tr><th>Tanggal</th><th>Mulai</th><th>Akun</th><th className="num">Durasi</th><th className="num">Tayangan</th><th className="num">Penonton unik</th><th className="num">Puncak</th></tr></thead>
            <tbody>{t.l.map((r) => (
              <tr key={r.id}>
                <td>{tanggalPendek(r.session_date)}</td><td>{r.started_at ? jam(r.started_at) : "-"}</td>
                <td>{accName.get(r.account_code) ?? r.account_code}</td><td className="num">{menitKeJam(r.duration_minutes)}</td>
                <td className="num">{angka(r.total_views)}</td><td className="num">{angka(r.unique_viewers)}</td><td className="num">{angka(r.peak_concurrent)}</td>
              </tr>
            ))}</tbody>
          </table></div>

          <h3>Kode promo ({angka(t.trx)} transaksi, {rupiah(t.jual)})</h3>
          {t.kode.length === 0 ? <p className="muted">Tidak ada transaksi di periode ini.</p> : (
            <div className="table-wrap"><table>
              <thead><tr><th>Kode</th><th className="num">Transaksi</th><th className="num">Penjualan</th></tr></thead>
              <tbody>{t.kode.map((c) => (
                <tr key={c.key}><td>{c.key}</td><td className="num">{angka(c.trx)}</td><td className="num">{rupiah(c.revenue)}</td></tr>
              ))}</tbody>
            </table></div>
          )}

          {t.p.some((r) => r.pelanggaran.length) && (
            <>
              <h3>Catatan pelanggaran (tetap dibayar)</h3>
              <ul>{t.p.filter((r) => r.pelanggaran.length).map((r, i) => (
                <li key={i}>{tanggalPendek(r.slot_date)}: {r.pelanggaran.join(", ")}</li>
              ))}</ul>
            </>
          )}
        </section>
      ))}
    </div>
  );
}
