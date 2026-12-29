import { hariIni, tanggalPanjang } from "@/lib/time";

export type PayPeriod = { id: string; start_date: string; end_date: string; pay_date: string | null; wa_konfirmasi: string };
export type PayReview = { period_id: string; talent_id: string; amount: number | string; hours: number | string; approved_at: string };

// talent baru bisa menyetujui setelah hari terakhir periode lewat (WIB)
export const sudahBerakhir = (p: { end_date: string }) => p.end_date < hariIni();

export const periodeLabel = (p: PayPeriod) => `${tanggalPanjang(p.start_date)} – ${tanggalPanjang(p.end_date)}`;
