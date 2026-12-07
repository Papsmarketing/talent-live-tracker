import Link from "next/link";
import { jam, menitKeJam, tanggalPendek } from "@/lib/time";

export type SessionRow = {
  id: string; session_date: string; started_at: string | null; duration_minutes: number | null; account_code: string;
  platform: string; total_views: number | null; unique_viewers: number | null; peak_concurrent: number | null;
  avg_watch_seconds: number | null; topic: string | null; review_status: string; talent_id: string | null;
};

const n = (v: number | null) => (v === null ? "–" : new Intl.NumberFormat("id-ID").format(v));

/** Tabel sesi live: satu baris per sesi, kolom rata supaya mudah dibandingkan. */
export function SessionTable({ rows, accName, nick }: { rows: SessionRow[]; accName: Map<string, string>; nick?: Map<string, string> }) {
  if (!rows.length) return <div className="empty"><strong>Belum ada data live</strong>Data yang disimpan akan muncul di sini.</div>;
  return (
    <div className="table-wrap"><table>
      <thead><tr>
        <th>Tanggal</th><th>Mulai</th>{nick && <th>Talent</th>}<th>Akun</th>
        <th className="num">Durasi</th><th className="num">Tayangan</th><th className="num">Penonton unik</th><th className="num">Puncak</th>
        <th>Materi</th><th />
      </tr></thead>
      <tbody>{rows.map((r) => (
        <tr key={r.id}>
          <td className="nw">{tanggalPendek(r.session_date)}</td>
          <td className="nw">{jam(r.started_at)}</td>
          {nick && <td className="nw">{r.talent_id ? nick.get(r.talent_id) ?? "?" : "Tanpa talent"}{r.review_status === "needs_review" && <> <span className="badge badge-pending">Perlu dicek</span></>}</td>}
          <td className="nw">{accName.get(r.account_code) ?? r.account_code}{r.platform === "instagram" ? " (IG)" : ""}</td>
          <td className="num nw">{r.duration_minutes ? menitKeJam(r.duration_minutes) : "–"}</td>
          <td className="num">{n(r.total_views)}</td>
          <td className="num">{n(r.unique_viewers)}</td>
          <td className="num">{n(r.peak_concurrent)}</td>
          <td className="small">{r.topic ?? ""}</td>
          <td><Link className="btn btn-ghost btn-sm" href={`/admin/live/baru?edit=${r.id}`}>Edit</Link></td>
        </tr>
      ))}</tbody>
    </table></div>
  );
}
