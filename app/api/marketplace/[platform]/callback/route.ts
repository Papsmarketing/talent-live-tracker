import { NextResponse, type NextRequest } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { connectShop } from "@/lib/marketplace";

export async function GET(req: NextRequest, { params }: { params: Promise<{ platform: string }> }) {
  await requireAdmin();
  const { platform } = await params;
  if (platform !== "shopee" && platform !== "tiktok") return NextResponse.json({ error: "platform tidak dikenal" }, { status: 404 });
  const back = (p: Record<string, string>) => NextResponse.redirect(new URL(`/admin/marketplace?${new URLSearchParams(p)}`, req.url));
  const state = req.cookies.get(`mp_state_${platform}`)?.value;
  if (!state || req.nextUrl.searchParams.get("state") !== state) {
    return back({ e: "Sesi penghubungan kedaluwarsa. Klik Hubungkan toko lagi." });
  }
  try {
    await connectShop(platform, req.nextUrl.searchParams);
  } catch (e) {
    console.error((e as Error).message);
    return back({ e: (e as Error).message });
  }
  const res = back({ ok: "toko" });
  res.cookies.delete({ name: `mp_state_${platform}`, path: "/api/marketplace" });
  return res;
}
