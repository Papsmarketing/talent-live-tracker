import { NextResponse, type NextRequest } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { authorizeUrl } from "@/lib/marketplace";

/** Admin membuka /api/marketplace/shopee/connect atau /tiktok/connect untuk mengizinkan toko. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ platform: string }> }) {
  await requireAdmin();
  const { platform } = await params;
  if (platform !== "shopee" && platform !== "tiktok") return NextResponse.json({ error: "platform tidak dikenal" }, { status: 404 });
  const state = crypto.randomUUID();
  let url: string;
  try { url = authorizeUrl(platform, req.nextUrl.origin, state); } catch (e) {
    return NextResponse.redirect(new URL(`/admin/marketplace?${new URLSearchParams({ e: (e as Error).message })}`, req.url));
  }
  const res = NextResponse.redirect(url);
  res.cookies.set(`mp_state_${platform}`, state, { httpOnly: true, secure: true, sameSite: "lax", maxAge: 600, path: "/api/marketplace" });
  return res;
}
