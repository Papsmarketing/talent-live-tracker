// Lokasi di GitHub: app/api/marketplace-cerebrum/route.ts
import { createHmac } from "node:crypto";
import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";

/** Antar admin ke dashboard Marketplace Cerebrum (Apps Script) dengan token sekali pakai berumur 60 detik. */
export async function GET() {
  const me = await requireAdmin();
  const url = process.env.MC_URL;
  const secret = process.env.MC_SECRET;
  if (!url || !secret) return new NextResponse("MC_URL dan MC_SECRET belum diisi di environment Vercel.", { status: 500 });
  const isi = Buffer.from(JSON.stringify({ n: me.nickname ?? me.email, exp: Date.now() + 60_000 })).toString("base64url");
  const tujuan = new URL(url);
  tujuan.searchParams.set("t", `${isi}.${createHmac("sha256", secret).update(isi).digest("base64url")}`);
  return NextResponse.redirect(tujuan);
}
