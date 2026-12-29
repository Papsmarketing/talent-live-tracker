// Lokasi di GitHub: app/(app)/page.tsx
import Link from "next/link";
import { redirect } from "next/navigation";
import { getMe } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { addDays, hariIni, jam, menitKeJam, rupiah, tanggalPendek } from "@/lib/time";
import { Notice } from "@/components/Notice";
import { Avatar } from "@/components/Avatar";
import { monthRange } from "@/components/AttendanceTable";
import { resolvePeriod } from "@/lib/period";
import { absen, absenLuarJadwal, selesaiLive } from "./actions";

type Att = {
  slot_id: string; account_code: string; slot_date: string; start_at: string; end_at: string; is_event: boolean;
  state: string; jam_absen: string | null; check_in_source: string | null; live_minutes: number; session_count: number;
};
const STATUS: Record<string, string> = { terjadwal: "Terjadwal", hadir: "Hadir", izin: "Izin", alpha: "Tidak hadir", telat: "Telat" };

export default async function Beranda({ searchParams }: { searchParams: Promise<{ ok?: string; e?: string; sim?: string }> }) {
  const me = await getMe();
  if (me.role === "admin") redirect("/admin");
  const sp = await searchParams;
  const today = hariIni();
  const r = monthRange();
  const per = await resolvePeriod({});
  const supabase = await createClient();

  const [{ data: rows }, { data: accounts }, { data: checkins }, { data: month }, { data: pay }, { data: teamToday }, { data: dir }, { data: myChanges }] = await Promise.all([
    supabase.from("v_attendance")
      .select("slot_id, account_code, slot_date, start_at, end_at, is_event, state, jam_absen, check_in_source, live_minutes, session_count")
      .eq("talent_id", me.talentId!).gte("slot_date", today).lte("slot_date", addDays(today, 6)).order("start_at"),
    supabase.from("live_accounts").select("code, name, device_note, rooms(name)"),
    supabase.from("attendance_checkins").select("slot_id, checked_in_at, checked_out_at").eq("talent_id", me.talentId!)
      .gte("checked_in_at", `${addDays(today, -1)}T00:00:00+07:00`),
    supabase.from("v_attendance").select("state").eq("talent_id", me.talentId!).gte("slot_date", r.start).lte("slot_date", today),
    supabase.from("v_slot_pay").select("live_minutes, amount").eq("talent_id", me.talentId!).gte("slot_date", per.start).lte("slot_date", per.end),
    supabase.from("schedule_slots").select("id, talent_id, account_code, start_at, end_at").eq("status", "scheduled").eq("slot_date", today).neq("talent_id", me.talentId!).order("start_at"),
    supabase.from("v_talent_directory").select("id, nickname"),
    supabase.from("schedule_changes").select("slot_id"),
  ]);

  const accName = (c: string) => (accounts ?? []).find((a) => a.code === c)?.name ?? c;
  const roomOf = (c: string) => {
    const a = (accounts ?? []).find((x) => x.code === c) as { rooms?: { name: string } | { name: string }[] | null; device_note?: string | null } | undefined;
    const r = Array.isArray(a?.rooms) ? a?.rooms[0] : a?.rooms;
    return { room: r?.name ?? null, device: a?.device_note ?? null };
  };
  const ci = new Map((checkins ?? []).map((c) => [c.slot_id, c]));
  const slots = (rows ?? []) as Att[];
  const now = Date.now();
  const todays = slots.filter((s) => s.slot_date === today);
  const focus = todays.find((s) => now <= new Date(s.end_at).getTime());
  const rest = slots.filter((s) => s !== focus && new Date(s.end_at).getTime() >= now);
  const past = (month ?? []).filter((m) => m.state !== "terjadwal");
  const hadir = past.filter((m) => m.state === "hadir").length;
  const nickOf = (id: string) => (dir ?? []).find((d) => d.id === id)?.nickname ?? "?";
  const changed = new Set((myChanges ?? []).map((c) => c.slot_id));
  // Absen yang belum ditutup dianggap selesai otomatis begitu jam akhir slotnya lewat
  const openIds = (checkins ?? []).filter((c) => !c.checked_out_at).map((c) => c.slot_id);
  const { data: openSlots } = openIds.length
    ? await supabase.from("schedule_slots").select("id, end_at").in("id", openIds)
    : { data: [] as { id: string; end_at: string }[] };
  const onAirAny = (openSlots ?? []).some((s) => now <= new Date(s.end_at).getTime());
  const inWin = (s: { start_at: string; end_at: string }) => now >= new Date(s.start_at).getTime() - 3600_000 && now <= new Date(s.end_at).getTime();
  // Tukar shift: semua slot talent lain hari ini yang belum selesai (tidak lagi dibatasi 1 jam sebelum mulai)
  const swapCands = (teamToday ?? []).filter((s) => now <= new Date(s.end_at).getTime());
  // Panel "Absen di luar jadwal" dibuka otomatis kalau tombol absen slot sendiri belum muncul
  const focusNotOpen = !!focus && now < new Date(focus.start_at).getTime() - 3600_000;
  const movable = slots.filter((s) => !inWin(s) && new Date(s.end_at).getTime() > now && !ci.has(s.slot_id) && !changed.has(s.slot_id));
  const myTodayOpen = todays.find((s) => !ci.has(s.slot_id) && !changed.has(s.slot_id) && !inWin(s));
  const menit = (pay ?? []).reduce((a, p) => a + (p.live_minutes ?? 0), 0);
  const gaji = (pay ?? []).reduce((a, p) => a + Number(p.amount ?? 0), 0);

  // Simulasi absen (khusus admin di mode akun bayangan): hanya tampilan, tidak menyimpan apa pun
  const sim = me.impersonating && ["buka", "live", "selesai"].includes(sp.sim ?? "") ? (sp.sim as "buka" | "live" | "selesai") : null;
  const hf: Att | undefined = sim
    ? focus ?? {
        slot_id: "simulasi", account_code: rest[0]?.account_code ?? todays[0]?.account_code ?? slots[0]?.account_code ?? "JADIASN",
        slot_date: today, start_at: new Date(now - 15 * 60_000).toISOString(), end_at: new Date(now + 225 * 60_000).toISOString(),
        is_event: false, state: "terjadwal", jam_absen: null, check_in_source: null, live_minutes: 0, session_count: 0,
      }
    : focus;
  const simC = sim === "live" ? { checked_in_at: new Date(now - 5 * 60_000).toISOString(), checked_out_at: null as string | null }
    : sim === "selesai" ? { checked_in_at: new Date(now - 125 * 60_000).toISOString(), checked_out_at: new Date(now).toISOString() as string | null }
    : undefined;

  const [{ data: lastPay }, { data: myReviews }] = await Promise.all([
    supabase.from("pay_periods").select("id").lt("end_date", today).order("start_date", { ascending: false }).limit(1),
    supabase.from("pay_reviews").select("period_id").eq("talent_id", me.talentId!),
  ]);
  const cekId = (lastPay ?? []).find((p) => !(myReviews ?? []).some((v) => v.period_id === p.id))?.id;

  const nickOfMe = () => me.nickname ?? "Talent ini";
  let hero: React.ReactNode;
  if (!hf) {
    hero = (
      <section className="hero is-done">
        <span className="blob" aria-hidden />
        <span className="badge">{todays.length ? "Selesai untuk hari ini" : "Libur live"}</span>
        <div className="acc">{todays.length ? "Kerja bagus!" : "Tidak ada slot"}</div>
        <p className="meta">{todays.length ? "Semua slot hari ini sudah lewat. Pastikan data live sudah diisi." : "Kamu tidak punya jadwal live hari ini."}</p>
        {todays.length > 0 && <Link className="btn" href="/live/baru" style={{ marginTop: 14 }}>Isi data live</Link>}
      </section>
    );
  } else {
    const start = new Date(hf.start_at).getTime();
    const inWindow = sim ? true : now >= start - 60 * 60_000;
    const c = sim ? simC : ci.get(hf.slot_id);
    const onAir = c && !c.checked_out_at;
    const done = c?.checked_out_at;
    hero = (
      <section className={`hero${onAir ? " is-live" : done ? " is-done" : ""}`}>
        <span className="blob" aria-hidden />
        {onAir ? <span className="badge badge-live">Sedang live</span>
          : done ? <span className="badge badge-hadir">Selesai {jam(done)}</span>
          : inWindow ? <span className="badge badge-live">Slot dibuka</span>
          : <span className="badge">Nanti</span>}
        <div className="acc">{accName(hf.account_code)}</div>
        <div className="time">{jam(hf.start_at)}–{jam(hf.end_at)}{hf.is_event ? ", event" : ""}</div>
        {(roomOf(hf.account_code).room || roomOf(hf.account_code).device) && (
          <div className="row" style={{ marginTop: 10, gap: 8 }}>
            {roomOf(hf.account_code).room && <span className="room-pill">Ruang: {roomOf(hf.account_code).room}</span>}
            {roomOf(hf.account_code).device && <span className="room-pill">{roomOf(hf.account_code).device}</span>}
          </div>
        )}
        {hf.session_count > 0 && <p className="meta"><strong>{hf.session_count} data live tercatat</strong>, total {menitKeJam(hf.live_minutes)}. Masih live lagi? Tambahkan datanya.</p>}
        {sim && c && <p className="meta">Absen pukul {jam(c.checked_in_at)}</p>}
        {!sim && hf.jam_absen && <p className="meta">Absen pukul {hf.jam_absen}{hf.check_in_source === "data_live" ? " (dari data live)" : ""}</p>}

        {inWindow && !c && (
          sim ? (
            <div>
              <Link className="tally" href="/?sim=live" style={{ textDecoration: "none" }}><span className="tally-lamp" aria-hidden />Absen sekarang</Link>
              <p className="tally-hint">Jam dicatat otomatis saat tombol ditekan</p>
            </div>
          ) : (
          <form action={absen}>
            <input type="hidden" name="slot_id" value={hf.slot_id} />
            <button className="tally" type="submit"><span className="tally-lamp" aria-hidden />Absen sekarang</button>
            <p className="tally-hint">Jam dicatat otomatis saat tombol ditekan</p>
          </form>
          )
        )}
        {!inWindow && !c && <p className="meta">Tombol absen muncul pukul {jam(new Date(start - 60 * 60_000).toISOString())}. Mau menggantikan talent lain atau live lebih awal? Pakai &quot;Absen di luar jadwal&quot; di bawah.</p>}
        {onAir && (
          <>
            <div className="onair"><span className="dot" aria-hidden />Absen {jam(c!.checked_in_at)}. Tekan Selesai live setelah selesai.</div>
            <form action={selesaiLive} className="row" style={{ marginTop: 12 }}>
              <input type="hidden" name="slot_id" value={hf.slot_id} />
              {sim ? <Link className="btn" href="/?sim=selesai">Selesai live</Link> : <button className="btn" type="submit">Selesai live</button>}
              <Link className="btn btn-ghost" href={`/live/baru?akun=${hf.account_code}&tgl=${hf.slot_date}${hf.session_count === 0 && hf.jam_absen ? `&jam=${hf.jam_absen}` : ""}`}>{hf.session_count > 0 ? "Tambah data live" : "Isi data live"}</Link>
            </form>
          </>
        )}
        {done && <Link className="btn" href={`/live/baru?akun=${hf.account_code}&tgl=${hf.slot_date}${hf.session_count === 0 && hf.jam_absen ? `&jam=${hf.jam_absen}` : ""}`} style={{ marginTop: 14 }}>{hf.session_count > 0 ? "Tambah data live" : "Isi data live"}</Link>}
      </section>
    );
  }

  return (
    <>
      <div className="page-head">
        <div><h1>Hai, {me.nickname ?? "talent"}!</h1><p>{tanggalPendek(today)}</p></div>
        <span className="sticker">{todays.length} slot hari ini</span>
      </div>
      <Notice ok={sp.ok} e={sp.e} />
      {cekId && <div className="notice notice-warn">Gaji akan dicairkan. <Link href={`/slip?p=${cekId}`}>Cek absensimu dulu</Link>.</div>}
      {me.impersonating && (
        <section className="panel" style={{ marginBottom: 18 }}>
          <div className="panel-head"><h2>Simulasi absen</h2><span className="small muted">hanya tampilan, tidak ada yang tersimpan</span></div>
          <nav className="tabs-inline" aria-label="Simulasi absen" style={{ marginBottom: 0 }}>
            <Link href="/" aria-current={!sim ? "page" : undefined}>Kondisi asli</Link>
            <Link href="/?sim=buka" aria-current={sim === "buka" ? "page" : undefined}>1. Slot dibuka</Link>
            <Link href="/?sim=live" aria-current={sim === "live" ? "page" : undefined}>2. Setelah absen</Link>
            <Link href="/?sim=selesai" aria-current={sim === "selesai" ? "page" : undefined}>3. Setelah selesai</Link>
          </nav>
          {sim && !focus && <p className="metric-note">{nickOfMe()} tidak punya slot yang masih berjalan hari ini, jadi dipakai slot contoh.</p>}
        </section>
      )}
      {hero}

      {!onAirAny && (
        <details className="panel" style={{ marginTop: 4 }} open={focusNotOpen || undefined}>
          <summary><strong style={{ fontFamily: "var(--disp)", fontSize: "1.1rem" }}>Absen di luar jadwal</strong> <span className="muted small">live wajib sesuai jadwal; kalau berubah, pastikan sudah izin</span></summary>
          <div className="change-forms">
            <form action={absenLuarJadwal}>
              <h4>Tukar shift: aku menggantikan talent lain</h4>
              <input type="hidden" name="kind" value="tukar_shift" />
              {swapCands.length === 0 ? <p className="small muted">Tidak ada slot talent lain yang belum selesai hari ini.</p> : (
                <>
                  <select name="slot_id" required defaultValue="" aria-label="Slot yang digantikan">
                    <option value="" disabled>Pilih slot yang kamu gantikan</option>
                    {swapCands.map((c) => <option key={c.id} value={c.id}>{accName(c.account_code)} {jam(c.start_at)}–{jam(c.end_at)}, jadwal {nickOf(c.talent_id)}</option>)}
                  </select>
                  <select name="permitted_by" required defaultValue="" aria-label="Sudah izin ke siapa">
                    <option value="" disabled>Sudah izin ke siapa?</option>
                    <option value="Admin (Faisal)">Sudah izin ke Admin (Faisal)</option>
                    <option value="Tim Marketing">Sudah izin ke Tim Marketing</option>
                    <option value="belum">Belum izin (tercatat sebagai pelanggaran)</option>
                  </select>
                  <input name="note" placeholder="Keterangan, misalnya: diminta Nadya karena sakit" aria-label="Keterangan" />
                  <button className="btn" type="submit">Absen sebagai pengganti</button>
                </>
              )}
            </form>
            <form action={absenLuarJadwal}>
              <h4>Pindah jadwal: jadwalku dipindah ke sekarang</h4>
              <input type="hidden" name="kind" value="pindah_jadwal" />
              {movable.length === 0 ? <p className="small muted">Tidak ada jadwalmu yang bisa dipindah.</p> : (
                <>
                  <select name="slot_id" required defaultValue="" aria-label="Jadwal yang dipindah">
                    <option value="" disabled>Pilih jadwal yang dipindah</option>
                    {movable.map((m) => <option key={m.slot_id} value={m.slot_id}>{accName(m.account_code)}, {m.slot_date === today ? "hari ini" : tanggalPendek(m.slot_date)} {jam(m.start_at)}–{jam(m.end_at)}</option>)}
                  </select>
                  <select name="permitted_by" required defaultValue="" aria-label="Sudah izin ke siapa">
                    <option value="" disabled>Sudah izin ke siapa?</option>
                    <option value="Admin (Faisal)">Sudah izin ke Admin (Faisal)</option>
                    <option value="Tim Marketing">Sudah izin ke Tim Marketing</option>
                    <option value="belum">Belum izin (tercatat sebagai pelanggaran)</option>
                  </select>
                  <input name="note" placeholder="Alasan pindah, misalnya: pulang kuliah" aria-label="Alasan" />
                  <button className="btn" type="submit">Pindah ke sekarang & absen</button>
                </>
              )}
            </form>
            <form action={absenLuarJadwal}>
              <h4>Tidak sesuai jadwal: aku live di luar jadwal</h4>
              <input type="hidden" name="kind" value="tidak_sesuai" />
              {myTodayOpen ? (
                <>
                  <input type="hidden" name="slot_id" value={myTodayOpen.slot_id} />
                  <p className="small muted">Dicatat untuk jadwalmu hari ini: {accName(myTodayOpen.account_code)} {jam(myTodayOpen.start_at)}–{jam(myTodayOpen.end_at)}.</p>
                </>
              ) : (
                <select name="account_code" required defaultValue="" aria-label="Akun live">
                  <option value="" disabled>Live di akun apa?</option>
                  {(accounts ?? []).map((a) => <option key={a.code} value={a.code}>{a.name}</option>)}
                </select>
              )}
              <input name="note" required placeholder="Alasan (wajib), misalnya: jadwal malam bentrok kuliah" aria-label="Alasan" />
              <button className="btn" type="submit">Absen di luar jadwal</button>
            </form>
          </div>
        </details>
      )}

      <div className="sect"><span>Berikutnya</span><Link href="/jadwal">Kalender</Link></div>
      <section className="panel flush">
        {rest.length === 0 ? <p className="muted" style={{ padding: 20 }}>Belum ada slot lain dalam 6 hari ke depan.</p> : (
          <div className="list">
            {rest.slice(0, 6).map((s) => (
              <div key={s.slot_id} className="li">
                <Avatar name={accName(s.account_code)} />
                <div>
                  <div className="t">{accName(s.account_code)}{s.is_event ? " (event)" : ""}</div>
                  <div className="s">{s.slot_date === today ? "Hari ini" : tanggalPendek(s.slot_date)}, {jam(s.start_at)}–{jam(s.end_at)}{roomOf(s.account_code).room ? `, ${roomOf(s.account_code).room}` : ""}</div>
                </div>
                <span className={`badge badge-${s.state}`}>{s.slot_date === today ? "Nanti" : STATUS[s.state] ?? s.state}</span>
              </div>
            ))}
          </div>
        )}
      </section>

      <div className="sect"><span>Bulan ini</span><Link href="/absensi">Detail</Link></div>
      <div className="stats">
        <div className="stat"><strong>{hadir}/{past.length}</strong><span>Hadir</span></div>
        <div className="stat"><strong>{rupiah(gaji)}</strong><span><Link href="/gaji">Estimasi gaji {per.label}</Link></span></div>
        <div className="stat"><strong>{menitKeJam(menit)}</strong><span>Total live periode gaji</span></div>
      </div>
    </>
  );
}
