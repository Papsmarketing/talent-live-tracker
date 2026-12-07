// Lokasi di GitHub: app/(app)/admin/performa/page.tsx
import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { addDays, jam, menitKeJam, tanggalPendek } from "@/lib/time";
import { monthRange } from "@/components/AttendanceTable";
import { aggregate, daily, delta, fmtNum, groupBy, type PerfRow } from "@/lib/perf";
import { dayLabel, resolveRange } from "@/lib/range";
import { BarChart, LineChart, SERIES_COLORS } from "@/components/Chart";
import { PerfTable } from "@/components/PerfTable";
import { DailyMatrix } from "@/components/DailyMatrix";

const COLS = "id, talent_id, account_code, platform, session_date, started_at, duration_minutes, total_views, unique_viewers, peak_concurrent, avg_watch_seconds, active_viewers, topic";

/** Panah naik/turun dibanding periode sebelumnya. */
function Naik({ now, before }: { now: number | null; before: number | null }) {
  const d = delta(now, before);
  if (d === null) return <em className="small muted" style={{ display: "block", fontStyle: "normal" }}>tanpa pembanding</em>;
  const up = d >= 0;
  return <em className="small" style={{ display: "block", fontStyle: "normal", color: up ? "#1a7f37" : "#c62828" }}>{up ? "▲" : "▼"} {fmtNum(Math.abs(d), 0)}% dari periode sebelumnya</em>;
}

export default async function AdminPerforma({ searchParams }: { searchParams: Promise<{ m?: string; from?: string; to?: string; a?: string; t?: string; v?: string; g?: string }> }) {
  await requireAdmin();
  const sp = await searchParams;
  const r = resolveRange(sp);
  const supabase = await createClient();
  let q = supabase.from("live_sessions").select(COLS).gte("session_date", r.start).lte("session_date", r.end);
  if (sp.a) q = q.eq("account_code", sp.a);
  if (sp.t) q = q.eq("talent_id", sp.t);
  // Periode pembanding: bulan sebelumnya (mode bulan) atau rentang sama panjang tepat sebelum rentang ini (mode bebas)
  const nDays = Math.round((Date.parse(`${r.end}T00:00:00Z`) - Date.parse(`${r.start}T00:00:00Z`)) / 86400000) + 1;
  const pr = r.custom ? { start: addDays(r.start, -nDays), end: addDays(r.start, -1) } : monthRange(r.prev);
  let pq = supabase.from("live_sessions").select(COLS).gte("session_date", pr.start).lte("session_date", pr.end);
  if (sp.a) pq = pq.eq("account_code", sp.a);
  if (sp.t) pq = pq.eq("talent_id", sp.t);
  const [{ data }, { data: prevData }, { data: talents }, { data: accounts }] = await Promise.all([
    q, pq, supabase.from("talents").select("id, nickname").order("nickname"), supabase.from("live_accounts").select("code, name").order("name"),
  ]);
  const rows = (data ?? []) as PerfRow[];
  const nick = new Map((talents ?? []).map((t) => [t.id, t.nickname]));
  const acc = new Map((accounts ?? []).map((a) => [a.code, a.name]));
  const total = aggregate("all", rows);
  const before = aggregate("prev", (prevData ?? []) as PerfRow[]);
  const days = daily(rows, r.start, r.end);
  const perTalent = groupBy(rows, (x) => x.talent_id).sort((a, b) => (b.viewsPerHour ?? 0) - (a.viewsPerHour ?? 0));
  const perAkun = groupBy(rows, (x) => x.account_code).sort((a, b) => (b.viewsPerHour ?? 0) - (a.viewsPerHour ?? 0));
  const top = [...rows].filter((x) => x.total_views !== null).sort((a, b) => (b.total_views ?? 0) - (a.total_views ?? 0)).slice(0, 10);
  const qs = (p: Record<string, string | undefined>) =>
    "/admin/performa?" + new URLSearchParams(Object.entries({ ...(r.custom ? { from: r.start, to: r.end } : { m: r.month }), a: sp.a, t: sp.t, v: sp.v, g: sp.g, ...p }).filter(([, v]) => v) as [string, string][]);
  // Grafik per talent: satu garis per talent, metrik dipilih lewat ?g
  const g = sp.g === "tayangan" || sp.g === "jam" ? sp.g : "perjam";
  const talentIds = [...new Set(rows.map((x) => x.talent_id).filter((x): x is string => !!x))];
  const lineSeries = talentIds.map((id, i) => ({
    name: nick.get(id) ?? "?", color: SERIES_COLORS[i % SERIES_COLORS.length],
    values: daily(rows.filter((x) => x.talent_id === id), r.start, r.end).map((d) =>
      !d.menit ? null : g === "tayangan" ? d.views : g === "jam" ? Math.round((d.menit / 60) * 10) / 10 : Math.round((d.views / d.menit) * 60)),
  }));
  const view = sp.v === "talent" || sp.v === "akun" ? sp.v : "ringkasan";

  return (
    <>
      <div className="page-head">
        <div><h1>Performa live</h1><p>{r.label}{sp.a ? `, akun ${acc.get(sp.a)}` : ""}{sp.t ? `, ${nick.get(sp.t)}` : ""}</p></div>
        <div className="row">
          <Link className="btn btn-ghost btn-sm" href={qs({ m: r.prev, from: "", to: "" })}>Bulan sebelumnya</Link>
          <Link className="btn btn-ghost btn-sm" href={qs({ m: r.next, from: "", to: "" })}>Bulan berikutnya</Link>
        </div>
      </div>

      <nav className="tabs-inline" aria-label="Tampilan performa">
        <Link href={qs({ v: "" })} aria-current={view === "ringkasan" ? "page" : undefined}>Ringkasan</Link>
        <Link href={qs({ v: "talent" })} aria-current={view === "talent" ? "page" : undefined}>Harian per talent</Link>
        <Link href={qs({ v: "akun" })} aria-current={view === "akun" ? "page" : undefined}>Harian per aplikasi</Link>
      </nav>

      <form className="row" action="/admin/performa" style={{ marginBottom: 16 }}>
        {sp.v && <input type="hidden" name="v" value={sp.v} />}
        <label className="row small" style={{ gap: 6 }}>Dari <input type="date" name="from" defaultValue={r.start} required style={{ width: "auto" }} /></label>
        <label className="row small" style={{ gap: 6 }}>Sampai <input type="date" name="to" defaultValue={r.end} required style={{ width: "auto" }} /></label>
        <select name="a" defaultValue={sp.a ?? ""} aria-label="Akun" style={{ width: "auto" }}>
          <option value="">Semua akun</option>
          {(accounts ?? []).map((a) => <option key={a.code} value={a.code}>{a.name}</option>)}
        </select>
        <select name="t" defaultValue={sp.t ?? ""} aria-label="Talent" style={{ width: "auto" }}>
          <option value="">Semua talent</option>
          {(talents ?? []).map((t) => <option key={t.id} value={t.id}>{t.nickname}</option>)}
        </select>
        <button className="btn btn-ghost btn-sm" type="submit">Terapkan</button>
      </form>

      {view !== "ringkasan" ? (
        <section className="panel flush">
          <div className="band sky"><h2>{view === "talent" ? "Performa harian per talent" : "Performa harian per aplikasi"}</h2><span className="small">angka besar = tayangan TikTok</span></div>
          <DailyMatrix
            rows={rows}
            keyOf={(x) => (view === "talent" ? x.talent_id : x.account_code)}
            nameOf={(k) => (view === "talent" ? nick.get(k) ?? "?" : acc.get(k) ?? k)}
          />
          <p className="metric-note" style={{ padding: "0 20px 16px" }}>Setiap sel: total tayangan, durasi live, dan puncak penonton bersamaan di hari itu. Geser tabel ke samping di HP.</p>
        </section>
      ) : rows.length === 0 ? (
        <div className="panel empty"><strong>Belum ada data live di periode ini</strong>Pilih bulan lain atau ubah filter.</div>
      ) : (
        <>
          <section className="panel">
            <div className="stats">
              <div className="stat"><strong>{total.sesi}</strong><span>Sesi live</span><Naik now={total.sesi} before={before.sesi || null} /></div>
              <div className="stat"><strong>{menitKeJam(total.menit)}</strong><span>Total durasi</span><Naik now={total.menit} before={before.menit || null} /></div>
              <div className="stat"><strong>{fmtNum(total.views)}</strong><span>Total tayangan TikTok</span><Naik now={total.views} before={before.views || null} /></div>
              <div className="stat"><strong>{fmtNum(total.viewsPerHour)}</strong><span>Tayangan per jam live</span><Naik now={total.viewsPerHour} before={before.viewsPerHour} /></div>
              <div className="stat"><strong>{fmtNum(total.maxPeak)}</strong><span>Puncak penonton tertinggi</span><Naik now={total.maxPeak} before={before.maxPeak} /></div>
            </div>
            <p className="metric-note">Panah membandingkan dengan {r.custom ? "rentang sama panjang tepat sebelumnya" : "bulan sebelumnya"} ({pr.start} sampai {pr.end}). Tayangan per jam = total tayangan dibagi total jam live. Ini pembanding paling adil antar talent karena durasi live tiap orang berbeda.</p>
          </section>

          <section className="panel">
            <div className="panel-head"><h2>Tayangan per hari</h2><span className="small muted">Batang gelap = hari tertinggi</span></div>
            <BarChart title="Tayangan TikTok per hari" data={days.map((d) => ({ label: dayLabel(d.date, r), value: d.views }))} />
          </section>

          <section className="panel">
            <div className="panel-head"><h2>Tayangan per jam live, per hari</h2><span className="small muted">Naik-turunnya kualitas live, tidak terpengaruh lama live</span></div>
            <BarChart title="Tayangan per jam live per hari" data={days.map((d) => ({ label: dayLabel(d.date, r), value: d.menit ? Math.round((d.views / d.menit) * 60) : 0 }))} />
          </section>

          <section className="panel">
            <div className="panel-head"><h2>Perbandingan per talent</h2><span className="small muted">Satu garis per talent; titik kosong = tidak live di hari itu</span></div>
            <nav className="tabs-inline" aria-label="Metrik grafik per talent">
              <Link href={qs({ g: "" })} aria-current={g === "perjam" ? "page" : undefined}>Tayangan per jam</Link>
              <Link href={qs({ g: "tayangan" })} aria-current={g === "tayangan" ? "page" : undefined}>Total tayangan</Link>
              <Link href={qs({ g: "jam" })} aria-current={g === "jam" ? "page" : undefined}>Jam live</Link>
            </nav>
            <LineChart title="Perbandingan per talent" labels={days.map((d) => dayLabel(d.date, r))} series={lineSeries} unit={g === "jam" ? " jam" : ""} />
          </section>

          <section className="panel">
            <div className="panel-head"><h2>Per talent</h2><span className="small muted">Urut dari tayangan per jam tertinggi</span></div>
            <PerfTable rows={perTalent} label="Talent" name={(k) => nick.get(k) ?? "?"} />
          </section>

          <section className="panel">
            <h2 style={{ marginBottom: 14 }}>Per akun</h2>
            <PerfTable rows={perAkun} label="Akun" name={(k) => acc.get(k) ?? k} />
          </section>

          <section className="panel">
            <h2 style={{ marginBottom: 14 }}>10 sesi dengan tayangan tertinggi</h2>
            <div className="table-wrap"><table>
              <thead><tr><th /><th>Tanggal</th><th>Talent</th><th>Akun</th><th className="num">Durasi</th><th className="num">Tayangan</th><th className="num">Puncak</th><th>Materi</th></tr></thead>
              <tbody>{top.map((s, i) => (
                <tr key={s.id}>
                  <td className="rank">{i + 1}</td>
                  <td className="nw">{tanggalPendek(s.session_date)}<div className="small muted">{jam(s.started_at)}</div></td>
                  <td>{nick.get(s.talent_id ?? "") ?? "–"}</td><td>{acc.get(s.account_code)}</td>
                  <td className="num">{menitKeJam(s.duration_minutes)}</td><td className="num">{fmtNum(s.total_views)}</td>
                  <td className="num">{fmtNum(s.peak_concurrent)}</td><td className="small">{s.topic ?? ""}</td>
                </tr>
              ))}</tbody>
            </table></div>
          </section>
        </>
      )}
    </>
  );
}
