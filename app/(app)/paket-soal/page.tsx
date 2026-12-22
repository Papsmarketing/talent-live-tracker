import Link from "next/link";
import { getMe } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { addDays, hariIni, isYmd, tanggalPanjang } from "@/lib/time";
import { Notice } from "@/components/Notice";
import { pilihPaket, batalkanPilihan, tambahPaket, aturPaket, hapusPaket } from "./actions";

export default async function PaketSoalPage({ searchParams }: { searchParams: Promise<{ t?: string; ok?: string; e?: string }> }) {
  const me = await getMe();
  const sp = await searchParams;
  const today = hariIni();
  const tanggal = isYmd(sp.t) && sp.t >= today ? sp.t : today;
  const isAdmin = me.role === "admin";
  const supabase = await createClient();

  const [{ data: rawPackages }, { data: picks }, { data: talents }] = await Promise.all([
    supabase.from("question_packages").select("id, name, is_active").order("name"),
    supabase.from("package_picks").select("id, package_id, talent_id").eq("pick_date", tanggal),
    supabase.from("v_talent_directory").select("id, nickname"),
  ]);
  const nick = new Map((talents ?? []).map((t) => [t.id, t.nickname]));
  const takenBy = new Map((picks ?? []).map((p) => [p.package_id, p]));
  const mine = (picks ?? []).find((p) => p.talent_id === me.talentId);
  // urut angka: Paket 2 sebelum Paket 10
  const packages = (rawPackages ?? []).sort((a, b) => a.name.localeCompare(b.name, "id", { numeric: true }));
  const pkgName =new Map((packages ?? []).map((p) => [p.id, p.name]));
  const free = (packages ?? []).filter((p) => p.is_active && !takenBy.has(p.id));
  const days = Array.from({ length: 7 }, (_, i) => addDays(today, i));

  return (
    <>
      <div className="page-head"><div><h1>Paket soal</h1><p>Pilih paket soal untuk live kamu. Satu paket hanya bisa dipakai satu talent per hari, jadi tidak akan bentrok.</p></div></div>
      <Notice ok={sp.ok} e={sp.e} />
      <div className="row" style={{ marginBottom: 16, flexWrap: "wrap" }}>
        {days.map((d) => (
          <Link key={d} className={`btn btn-sm ${d === tanggal ? "" : "btn-ghost"}`} href={`/paket-soal?t=${d}`}>{d === today ? "Hari ini" : tanggalPanjang(d)}</Link>
        ))}
      </div>

      <div className="grid-2">
        <section className="panel">
          <h2 style={{ marginBottom: 14 }}>{tanggalPanjang(tanggal)}</h2>
          {me.talentId && (mine ? (
            <div className="stack">
              <p>Pilihan kamu: <strong>{pkgName.get(mine.package_id)}</strong></p>
              <form action={batalkanPilihan}>
                <input type="hidden" name="id" value={mine.id} />
                <input type="hidden" name="tanggal" value={tanggal} />
                <button className="btn btn-bad btn-sm" type="submit">Ganti paket (batalkan pilihan ini)</button>
              </form>
            </div>
          ) : (
            <form action={pilihPaket} className="form">
              <input type="hidden" name="tanggal" value={tanggal} />
              <div className="field">
                <label htmlFor="paket_id">Paket yang kamu pakai</label>
                <select id="paket_id" name="paket_id" required defaultValue="">
                  <option value="" disabled>{free.length ? "Pilih paket" : "Tidak ada paket tersisa"}</option>
                  {free.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </div>
              <div className="row"><button className="btn" type="submit" disabled={!free.length}>Simpan pilihan</button></div>
            </form>
          ))}
          {!me.talentId && <p className="muted">Akun admin tidak memilih paket. Lihat daftar di samping.</p>}
        </section>

        <section className="panel">
          <h2 style={{ marginBottom: 14 }}>Pemakaian paket</h2>
          {(packages ?? []).length === 0 && <p className="muted">Admin belum menambahkan paket.</p>}
          <div className="table-wrap"><table>
            <thead><tr><th>Paket</th><th>Dipakai oleh</th>{isAdmin && <th />}</tr></thead>
            <tbody>{(packages ?? []).filter((p) => p.is_active || takenBy.has(p.id)).map((p) => {
              const t = takenBy.get(p.id);
              return (
                <tr key={p.id}>
                  <td>{p.name}</td>
                  <td>{t ? <strong>{nick.get(t.talent_id) ?? "?"}</strong> : <span className="muted">Kosong</span>}</td>
                  {isAdmin && <td>{t && (
                    <form action={batalkanPilihan}>
                      <input type="hidden" name="id" value={t.id} /><input type="hidden" name="tanggal" value={tanggal} />
                      <button className="btn btn-ghost btn-sm" type="submit">Lepas</button>
                    </form>
                  )}</td>}
                </tr>
              );
            })}</tbody>
          </table></div>
        </section>
      </div>

      {isAdmin && (
        <section className="panel" style={{ marginTop: 16 }}>
          <h2 style={{ marginBottom: 14 }}>Kelola daftar paket</h2>
          <form action={tambahPaket} className="form">
            <div className="field"><label htmlFor="names">Tambah paket (satu per baris)</label><textarea id="names" name="names" placeholder={"Paket 1\nPaket 2"} /></div>
            <div className="row"><button className="btn" type="submit">Tambah</button></div>
          </form>
          <div className="table-wrap" style={{ marginTop: 14 }}><table>
            <tbody>{(packages ?? []).map((p) => (
              <tr key={p.id}>
                <td>{p.name}</td>
                <td>
                  <form action={aturPaket}>
                    <input type="hidden" name="id" value={p.id} />
                    <input type="hidden" name="aktif" value={p.is_active ? "0" : "1"} />
                    <button className="btn btn-ghost btn-sm" type="submit">{p.is_active ? "Nonaktifkan" : "Aktifkan"}</button>
                  </form>
                  {!p.is_active && (
                    <form action={hapusPaket} style={{ marginTop: 6 }}>
                      <input type="hidden" name="id" value={p.id} />
                      <button className="btn btn-bad btn-sm" type="submit">Hapus permanen</button>
                    </form>
                  )}
                </td>
              </tr>
            ))}</tbody>
          </table></div>
        </section>
      )}
    </>
  );
}
