import { Readable } from "node:stream";
import ExcelJS from "exceljs";

/** Baca file ekspor pesanan Seller Centre (Shopee / TikTok Shop). Hanya kolom pesanan & produk; data pembeli diabaikan. */

export type ImportedOrder = { order_id: string; status: string; total: number; ordered_at: string; items: { name: string; qty: number }[] };

// Nama kolom yang dikenali (Indonesia dan Inggris), huruf kecil.
const KOLOM = {
  order_id: ["no. pesanan", "order id"],
  status: ["status pesanan", "order status"],
  waktu: ["waktu pesanan dibuat", "created time"],
  produk: ["nama produk", "product name"],
  qty: ["jumlah", "quantity"],
  total: ["total pembayaran", "order amount"],
};

const teks = (v: unknown): string => {
  if (v instanceof Date) return v.toISOString().replace("Z", ""); // Excel menyimpan jam setempat sebagai UTC
  if (v && typeof v === "object") return teks((v as any).text ?? (v as any).result ?? (v as any).richText?.map((t: any) => t.text).join(""));
  return String(v ?? "").trim();
};

/** "85.000", "Rp 85,000", 85000 → 85000. Rupiah tanpa sen. */
function angka(v: unknown) {
  if (typeof v === "number") return Math.round(v);
  return Number(teks(v).replace(/[.,]\d{1,2}$/, "").replace(/\D/g, ""));
}

/** "2026-12-01 10:15" atau "01/12/2026 10:15:00" (hari/bulan/tahun), dianggap WIB. */
function waktu(v: unknown): string | null {
  const s = teks(v);
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/);
  const id = s.match(/^(\d{2})\/(\d{2})\/(\d{4}) (\d{2}):(\d{2})/);
  const [y, m, d, h, min] = iso ? iso.slice(1) : id ? [id[3], id[2], id[1], id[4], id[5]] : [];
  if (!y || Number(m) > 12) return null;
  const t = Date.parse(`${y}-${m}-${d}T${h}:${min}:00+07:00`);
  return Number.isNaN(t) ? null : new Date(t).toISOString();
}

export function parseRows(rows: unknown[][]): { orders: ImportedOrder[]; dilewati: number } {
  const head = (rows[0] ?? []).map((h) => teks(h).replace(/^\uFEFF/, "").toLowerCase());
  const at = Object.fromEntries(Object.entries(KOLOM).map(([k, names]) => [k, head.findIndex((h) => names.includes(h))])) as Record<keyof typeof KOLOM, number>;
  const hilang = Object.entries(at).filter(([, i]) => i < 0).map(([k]) => KOLOM[k as keyof typeof KOLOM].join(" / "));
  if (hilang.length) throw new Error(`Kolom tidak ditemukan: ${hilang.join("; ")}. Kolom di file: ${head.filter(Boolean).join(", ")}`);

  const orders = new Map<string, ImportedOrder>();
  let dilewati = 0;
  for (const r of rows.slice(1)) {
    const id = teks(r[at.order_id]), name = teks(r[at.produk]), ordered_at = waktu(r[at.waktu]), qty = angka(r[at.qty]);
    if (!id || !name || !ordered_at || !qty) { if (r.some((c) => teks(c))) dilewati++; continue; }
    // Total pesanan berulang di tiap baris produk: ambil sekali saja.
    const o = orders.get(id) ?? { order_id: id, status: teks(r[at.status]), total: angka(r[at.total]), ordered_at, items: [] };
    o.items.push({ name, qty });
    orders.set(id, o);
  }
  return { orders: [...orders.values()], dilewati };
}

export async function parseFile(filename: string, buffer: Buffer) {
  const wb = new ExcelJS.Workbook();
  let sheet: ExcelJS.Worksheet | undefined;
  if (/\.csv$/i.test(filename)) {
    const delimiter = buffer.subarray(0, buffer.indexOf("\n") + 1).includes(";") ? ";" : ",";
    // map: biarkan teks apa adanya, ID pesanan 18 digit rusak bila diubah jadi angka.
    sheet = await wb.csv.read(Readable.from(buffer), { map: (v: string) => v, parserOptions: { delimiter } });
  } else if (/\.xlsx$/i.test(filename)) {
    await wb.xlsx.load(buffer as any);
    sheet = wb.worksheets[0];
  } else throw new Error("File harus .xlsx atau .csv.");
  const rows: unknown[][] = [];
  sheet?.eachRow((row) => rows.push((row.values as unknown[]).slice(1)));
  // Array.from mengisi sel kosong (array bolong) supaya indeks kolom tetap.
  return parseRows(rows.map((r) => Array.from(r)));
}
