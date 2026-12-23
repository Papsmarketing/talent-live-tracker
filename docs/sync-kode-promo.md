# Sinkron kode promo

Live Hub mengambil transaksi sukses langsung dari API Markaz (`/api/transaction`), menjumlahkannya per kode talent per hari
bayar (nilai = `nominal`, klaim kupon tidak dihitung), lalu menyimpan ke `promo_sales_daily`. Data pelanggan tidak disimpan.

- Otomatis: jadwal di `vercel.json`, jam 14.00, 18.00, 21.00 WIB, 7 hari terakhir.
- Manual: tombol **Sinkronkan sekarang** di halaman Kode promo (maksimal 31 hari).
- Environment Vercel: `MARKAZ_API_KEY_KODEPROMO` dan `CRON_SECRET`.
- API key Markaz berlaku 30 hari. Kalau riwayat sinkron menampilkan "API Key expired", ambil key baru di Markaz > API Publik,
  ganti di Vercel, lalu deploy ulang.
