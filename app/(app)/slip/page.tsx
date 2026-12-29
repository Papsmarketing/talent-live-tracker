// Slip gaji per talent per periode pembayaran. Talent: cek absensi lalu setujui. Admin: cetak untuk diberikan.
import Link from "next/link";
import { notFound } from "next/navigation";
import { getMe } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { jam, menitKeJam, rupiah, tanggalPanjang, tanggalPendek } from "@/lib/time";
import { periodeLabel, sudahBerakhir, type PayPeriod, type PayReview } from "@/lib/pay";
import { STATUS_LABEL, type AttRow } from "@/components/AttendanceTable";
import { PrintButton } from "@/components/PrintButton";
import { Notice } from "@/components/Notice";
import type { SlotPay } from "@/components/SlotPayList";
import { setujuiAbsensi } from "../actions";

export default async function Slip({ searchParams }: { searchParams: Promise<{ p?: string; t?: string; ok?: string; e?: string }> }) {
  const me = await getMe();
  const sp = await searchParams;
  const talentId = me.role === "admin" ? sp.t : me.talentId;
  if (!sp.p || !talentId) notFound();
  const supabase = await createClient();
  const { data: per } = await supabase.from("pay_periods").select("*").eq("id", sp.p).maybeSingle();
  if (!per) notFound();
  const period = per as PayPeriod;
  const [{ data: talent }, { data: att }, { data: pay }, { data: accounts }, { data: review }, { data: bank }] = await Promise.all([
    supabase.from("talents").select("nickname, full_name, whatsapp").eq("id", talentId).maybeSingle(),
    supabase.from("v_attendance").select("*").eq("talent_id", talentId).gte("slot_date", period.start_date).lte("slot_date", period.end_date).order("start_at"),
    supabase.from("v_slot_pay").select("*").eq("talent_id", talentId).gte("slot_date", period.start_date).lte("slot_date", period.end_date).order("slot_date").order("sesi"),
    supabase.from("live_accounts").select("code, name"),
    supabase.from("pay_reviews").select("*").eq("period_id", period.id).eq("talent_id", talentId).maybeSingle(),
    supabase.from("talent_bank").select("bank_name, account_number, account_holder").eq("talent_id", talentId).maybeSingle(),
  ]);
  const accName = new Map((accounts ?? []).map((a) => [a.code, a.name]));
  const slots = ((att ?? []) as AttRow[]).filter((r) => r.state !== "terjadwal");
  const rows = (pay ?? []) as SlotPay[];
  const total = rows.reduce((n, r) => n + Number(r.amount), 0);
  const hours = rows.reduce((n, r) => n + Number(r.jam_sesi), 0);
  const menit = rows.reduce((n, r) => n + r.live_minutes, 0);
  const hitung = (s: string) => slots.filter((r) => r.state === s).length;
  const rv = review as PayReview | null;
  const berubah = !!rv && (Number(rv.amount) !== total || Number(rv.hours) !== hours);
  const nama = talent?.full_name || talent?.nickname || "?";
  const chat = `https://wa.me/${period.wa_konfirmasi}?text=${encodeURIComponent(`Halo Faisal, saya ${nama}. Absensi periode ${periodeLabel(period)} belum sesuai: `)}`;

  return (
    <div className="rekap">
      <div className="row no-print" style={{ marginBottom: 16 }}>
        <Link className="btn btn-ghost" href={me.role === "admin" ? "/admin/gaji/periode" : "/gaji"}>Kembali</Link>
        <PrintButton />
      </div>
      <div className="no-print"><Notice ok={sp.ok} e={sp.e} /></div>

      <section className="panel">
        <h1>Slip gaji</h1>
        <p><strong>{nama}</strong><br />Periode {periodeLabel(period)}{period.pay_date ? <><br />Tanggal bayar {tanggalPanjang(period.pay_date)}</> : null}</p>
        <div className="table-wrap"><table>
          <tbody>
            <tr><td>WhatsApp</td><td className="num">{talent?.whatsapp ?? "-"}</td></tr>
            <tr><td>Bank</td><td className="num">{bank?.bank_name ?? "-"}</td></tr>
            <tr><td>Nomor rekening</td><td className="num">{bank?.account_number ?? "-"}{bank?.account_holder ? ` a.n. ${bank.account_holder}` : ""}</td></tr>
            <tr><td>Hadir / izin / tidak hadir</td><td className="num">{hitung("hadir")} / {hitung("izin")} / {hitung("alpha")}</td></tr>
            <tr><td>Total durasi live</td><td className="num">{menitKeJam(menit)}</td></tr>
            <tr><td>Jam dibayar</td><td className="num">{hours} jam</td></tr>
            <tr><td><strong>Total dibayarkan</strong></td><td className="num"><strong>{rupiah(total)}</strong></td></tr>
            <tr><td>Status cek absensi</td><td className="num">{!rv ? "Belum dicek talent" : berubah ? `Data berubah setelah disetujui (dulu ${rupiah(rv.amount)})` : `Disetujui ${tanggalPanjang(rv.approved_at)}`}</td></tr>
          </tbody>
        </table></div>

        <h3>Rincian pembayaran</h3>
        {rows.length === 0 ? <p className="muted">Tidak ada sesi dibayar di periode ini.</p> : (
          <div className="table-wrap"><table>
            <thead><tr><th>Tanggal</th><th>Sesi</th><th className="num">Jam</th><th className="num">Jumlah</th></tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={`${r.slot_date}-${r.sesi}`}><td>{tanggalPendek(r.slot_date)}</td><td>{r.sesi_label}</td><td className="num">{r.jam_sesi}</td><td className="num">{rupiah(r.amount)}</td></tr>
            ))}</tbody>
          </table></div>
        )}

        <h3>Absensi</h3>
        <div className="table-wrap"><table>
          <thead><tr><th>Tanggal</th><th>Jadwal</th><th>Akun</th><th>Status</th><th>Absen</th></tr></thead>
          <tbody>{slots.map((r) => (
            <tr key={r.slot_id}>
              <td>{tanggalPendek(r.slot_date)}</td><td>{jam(r.start_at)}–{jam(r.end_at)}</td><td>{accName.get(r.account_code) ?? r.account_code}</td>
              <td>{STATUS_LABEL[r.state] ?? r.state}</td><td>{r.jam_absen ?? "-"}</td>
            </tr>
          ))}</tbody>
        </table></div>
      </section>

      {me.role === "talent" && !sudahBerakhir(period) && (
        <section className="panel no-print">
          <h2>Periode masih berjalan</h2>
          <p>Jumlah di atas masih sementara. Tombol setuju muncul setelah {tanggalPanjang(period.end_date)}.</p>
        </section>
      )}

      {me.role === "talent" && sudahBerakhir(period) && (!rv || berubah) && (
        <section className="panel no-print">
          <h2>Cek dulu sebelum gaji dicairkan</h2>
          <p>Apakah absensi dan jumlah di atas sudah sesuai?</p>
          <div className="row">
            <form action={setujuiAbsensi}>
              <input type="hidden" name="period_id" value={period.id} />
              <button className="btn" type="submit">Sudah sesuai, setujui</button>
            </form>
            <a className="btn btn-ghost" href={chat} target="_blank" rel="noreferrer">Belum sesuai, chat Faisal</a>
          </div>
        </section>
      )}
    </div>
  );
}
