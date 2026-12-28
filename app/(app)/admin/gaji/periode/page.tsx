// Admin: tentukan periode pembayaran, pantau siapa yang sudah menyetujui absensinya, buka slip.
import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { rupiah, tanggalPanjang } from "@/lib/time";
import { periodeLabel, type PayPeriod, type PayReview } from "@/lib/pay";
import { Notice } from "@/components/Notice";
import { Avatar } from "@/components/Avatar";
import type { SlotPay } from "@/components/SlotPayList";
import { buatPeriodeBayar, hapusPeriodeBayar } from "../../actions";

export default async function PeriodeBayar({ searchParams }: { searchParams: Promise<{ ok?: string; e?: string }> }) {
  await requireAdmin();
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data: periods, error }, { data: reviews }, { data: talents }] = await Promise.all([
    supabase.from("pay_periods").select("*").order("start_date", { ascending: false }).limit(12),
    supabase.from("pay_reviews").select("*"),
    supabase.from("talents").select("id, nickname").order("nickname"),
  ]);
  const list = (periods ?? []) as PayPeriod[];
  const pays = await Promise.all(list.map((p) =>
    supabase.from("v_slot_pay").select("talent_id, amount, jam_sesi").gte("slot_date", p.start_date).lte("slot_date", p.end_date)));

  return (
    <>
      <div className="page-head">
        <div><h1>Pembayaran gaji</h1><p>Tentukan rentang yang dibayar. Talent langsung bisa mengecek dan menyetujui absensinya.</p></div>
        <Link className="btn btn-ghost btn-sm" href="/admin/gaji">Estimasi gaji</Link>
      </div>
      <Notice ok={sp.ok} e={sp.e ?? (error ? "Tabel periode belum ada. Jalankan docs/periode-gaji.sql di Supabase." : undefined)} />

      <section className="panel">
        <form action={buatPeriodeBayar}>
          <div className="form-grid">
            <div className="field"><label htmlFor="start_date">Dari tanggal</label><input id="start_date" type="date" name="start_date" required /></div>
            <div className="field"><label htmlFor="end_date">Sampai tanggal</label><input id="end_date" type="date" name="end_date" required /></div>
            <div className="field"><label htmlFor="pay_date">Tanggal bayar</label><input id="pay_date" type="date" name="pay_date" /></div>
            <div className="field"><label htmlFor="wa">WhatsApp Faisal</label><input id="wa" name="wa" inputMode="tel" required placeholder="0812..." defaultValue={list[0]?.wa_konfirmasi} /></div>
          </div>
          <button className="btn" type="submit" style={{ marginTop: 14 }}>Ajukan cek absensi</button>
        </form>
      </section>

      {list.map((p, i) => {
        const rows = (pays[i].data ?? []) as Pick<SlotPay, "talent_id" | "amount" | "jam_sesi">[];
        const per = (talents ?? []).map((t) => {
          const r = rows.filter((x) => x.talent_id === t.id);
          const amount = r.reduce((n, x) => n + Number(x.amount), 0);
          const hours = r.reduce((n, x) => n + Number(x.jam_sesi), 0);
          const rv = ((reviews ?? []) as PayReview[]).find((v) => v.period_id === p.id && v.talent_id === t.id);
          return { ...t, n: r.length, amount, rv, berubah: !!rv && (Number(rv.amount) !== amount || Number(rv.hours) !== hours) };
        }).filter((t) => t.n > 0 || t.rv);
        return (
          <section key={p.id} className="panel flush" style={{ marginTop: 20 }}>
            <div className="band lime"><h2>{periodeLabel(p)}</h2><span className="small">{p.pay_date ? `bayar ${tanggalPanjang(p.pay_date)}, ` : ""}total {rupiah(per.reduce((n, t) => n + t.amount, 0))}</span></div>
            <div className="list">
              {per.map((t) => (
                <div key={t.id} className="li">
                  <Avatar name={t.nickname} />
                  <div>
                    <div className="t">{t.nickname}</div>
                    <div className="chg">
                      {!t.rv ? <span className="badge badge-pending">belum dicek</span>
                        : t.berubah ? <span className="badge badge-alpha">data berubah, perlu disetujui ulang</span>
                        : <span className="badge badge-hadir">disetujui</span>}
                    </div>
                  </div>
                  <div className="r"><strong>{rupiah(t.amount)}</strong><Link className="small" href={`/slip?p=${p.id}&t=${t.id}`}>Slip gaji</Link></div>
                </div>
              ))}
              {per.length === 0 && <div className="empty">Tidak ada sesi dibayar di rentang ini.</div>}
            </div>
            <details style={{ padding: "0 20px 16px" }}>
              <summary className="small muted">Hapus periode ini</summary>
              <form action={hapusPeriodeBayar} style={{ marginTop: 8 }}>
                <input type="hidden" name="id" value={p.id} />
                <button className="btn btn-ghost btn-sm" type="submit">Ya, hapus beserta persetujuannya</button>
              </form>
            </details>
          </section>
        );
      })}
    </>
  );
}
