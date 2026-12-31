# Shopee & TikTok Shop (pesanan dan produk)

Hanya membaca. Data pembeli tidak disimpan.

## Pasang
1. Jalankan `docs/marketplace.sql` di Supabase SQL Editor.
2. Daftar app, isi Redirect URL:
   - Shopee (open.shopee.com): domain aplikasi ini
   - TikTok Shop (partner.tiktokshop.com): `https://<domain>/api/marketplace/tiktok/callback`
3. Isi environment di Vercel (lihat `env.example`), lalu deploy.
4. Login sebagai admin, buka `/api/marketplace/shopee/connect` dan `/api/marketplace/tiktok/connect`.

## Sinkron
Jadwal harian di `vercel.json` (06.00 WIB): pesanan yang berubah 3 hari terakhir dan semua produk aktif.
Token diperbarui otomatis saat sinkron. Jika sinkron mati lama sampai refresh token kedaluwarsa, hubungkan ulang.

## Tes
`node --test lib/marketplace-sign.test.mjs`

Data tampil di menu **Marketplace** (admin). Tombol "Sinkronkan sekarang" menarik 15 hari terakhir.

## Tanpa API: upload file
Ekspor daftar pesanan dari Seller Centre (.xlsx/.csv), lalu upload di menu Marketplace. Hanya kolom pesanan dan produk yang dibaca.
`node --test lib/marketplace-import.test.mjs`
