import { NextResponse, type NextRequest } from "next/server";
import { syncMarketplace } from "@/lib/marketplace";

export const maxDuration = 60;

/** Dipanggil jadwal Vercel (vercel.json); Vercel mengirim Authorization: Bearer <CRON_SECRET>. */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  try {
    const shops = await syncMarketplace();
    return NextResponse.json({ shops }, { status: shops.some((s) => s.error) ? 500 : 200 });
  } catch (e) {
    console.error((e as Error).message);
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
