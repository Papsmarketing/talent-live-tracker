"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getMe, requireAdmin } from "@/lib/auth";
import { hariIni, isYmd } from "@/lib/time";

const PATH = "/paket-soal";

function back(params: Record<string, string>): never {
  redirect(`${PATH}?${new URLSearchParams(params)}`);
}
const s = (v: FormDataEntryValue | null) => String(v ?? "").trim();

export async function pilihPaket(formData: FormData) {
  const me = await getMe();
  const tanggal = s(formData.get("tanggal"));
  if (me.impersonating) back({ t: tanggal, e: "Mode akun bayangan hanya untuk melihat." });
  if (!me.talentId) back({ t: tanggal, e: "Akun ini tidak tertaut ke talent." });
  if (!isYmd(tanggal) || tanggal < hariIni()) back({ e: "Tanggal tidak valid." });
  const paketId = s(formData.get("paket_id"));
  if (!paketId) back({ t: tanggal, e: "Pilih paket dulu." });

  const supabase = await createClient();
  const { error } = await supabase.from("package_picks").insert({ package_id: paketId, talent_id: me.talentId, pick_date: tanggal });
  if (error) {
    back({ t: tanggal, e: error.code === "23505"
      ? "Paket ini sudah diambil talent lain di tanggal itu, atau kamu sudah punya pilihan hari itu. Muat ulang dan cek daftar."
      : error.message });
  }
  revalidatePath(PATH);
  back({ t: tanggal, ok: "paket-pilih" });
}

export async function batalkanPilihan(formData: FormData) {
  const me = await getMe();
  const tanggal = s(formData.get("tanggal"));
  if (me.impersonating) back({ t: tanggal, e: "Mode akun bayangan hanya untuk melihat." });
  const supabase = await createClient();
  const { error } = await supabase.from("package_picks").delete().eq("id", s(formData.get("id")));
  if (error) back({ t: tanggal, e: error.message });
  revalidatePath(PATH);
  back({ t: tanggal, ok: "paket-batal" });
}

export async function tambahPaket(formData: FormData) {
  await requireAdmin();
  const names = s(formData.get("names")).split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
  if (!names.length) back({ e: "Tulis nama paket, satu per baris." });
  const supabase = await createClient();
  const { error } = await supabase.from("question_packages").upsert(names.map((name) => ({ name })), { onConflict: "name", ignoreDuplicates: true });
  if (error) back({ e: error.message });
  revalidatePath(PATH);
  back({ ok: "paket-tambah" });
}

/** Hapus permanen. Hanya paket nonaktif, dan riwayat pemakaiannya ikut terhapus. */
export async function hapusPaket(formData: FormData) {
  await requireAdmin();
  const supabase = await createClient();
  const { data, error } = await supabase.from("question_packages")
    .delete().eq("id", s(formData.get("id"))).eq("is_active", false).select("id");
  if (error) back({ e: error.message });
  if (!data?.length) back({ e: "Paket tidak ditemukan atau masih aktif. Nonaktifkan dulu." });
  revalidatePath(PATH);
  back({ ok: "paket-hapus" });
}

export async function aturPaket(formData: FormData) {
  await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase.from("question_packages")
    .update({ is_active: s(formData.get("aktif")) === "1" }).eq("id", s(formData.get("id")));
  if (error) back({ e: error.message });
  revalidatePath(PATH);
  back({ ok: "paket-atur" });
}
