import { NextResponse, type NextRequest } from "next/server";
import { sinkronPromo } from "@/lib/promo-sync";

export const maxDuration = 60;

/** Dipanggil jadwal Vercel (vercel.json); Vercel mengirim Authorization: Bearer <CRON_SECRET>. */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  try {
    return NextResponse.json({ ok: true, rows: await sinkronPromo() });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
