# Tahap 6: Integrasi Full-Stack dan Deployment

## Status checklist

| Checklist | Status | Bukti |
|---|---|---|
| Integrasi frontend-backend | Selesai | Alur pesanan user dan vendor, `tests/e2e/order-flow.spec.ts` |
| Pengujian end-to-end | Selesai | 6 skenario browser lulus di lokal dan GitHub Actions |
| Aplikasi live | Selesai | <https://mealit-apps.kodelokal.store>, `/api/health` membalas `ok` untuk aplikasi dan database (26 Desember 2026, commit `1915733`) |
| Dokumentasi deployment | Selesai | Bagian "Panduan deployment" di bawah |
| Video YouTube publik | **Belum** | Kerangka video ada di akhir dokumen |

## Jawaban pertanyaan

### 1. Bagaimana frontend terhubung ke backend secara end-to-end?

Frontend dan backend berada dalam satu aplikasi Next.js dan satu domain. Halaman React memanggil backend lewat server action (misalnya membuat pesanan) dan REST API `/api/*` (misalnya daftar menu dan pelacakan pesanan). Setiap request melewati middleware, pengecekan session dan role, serta validasi, lalu Prisma membaca atau menulis PostgreSQL.

Contoh: user menekan "Pesan Sekarang", server menghitung harga dari database dan menyimpan pesanan. Pesanan muncul di portal vendor. Saat vendor mengubah status, halaman user mengambil status baru tiap 5 detik.

### 2. Bagaimana CORS, environment variable, dan konfigurasi production dikelola?

- **CORS.** Origin luar ditolak secara default karena frontend dan API satu domain. Origin tambahan didaftarkan di `ALLOWED_ORIGINS`; wildcard `*` diabaikan.
- **Environment variable.** Rahasia disimpan di Vercel dan di `.env` lokal yang tidak ikut Git. Daftar namanya ada di `.env.example`. Hanya variabel `NEXT_PUBLIC_*` yang terkirim ke browser.
- **Production.** Semua respons membawa header `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, dan `Permissions-Policy`. Upload wajib memakai Cloudinary. `/api/health` memeriksa aplikasi dan database.

### 3. Bagaimana aplikasi diuji dari sisi fungsional, keamanan, dan performa?

| Sisi | Cara | Hasil |
|---|---|---|
| Fungsional | `npm test` | 27 lulus |
| Fungsional | `npm run test:e2e` pada build production | 6 lulus |
| Fungsional | `npm run test:api` | 7 lulus, 1 dilewati (butuh cookie manual) |
| Keamanan | `npm run test:security` | 12 lulus |
| Performa | `npm run test:perf`, 100 request, 10 bersamaan | Lokal: p95 di bawah 100 ms, 0 error |
| Performa | Perintah yang sama di domain live, dua kali | Halaman statis p95 80 sampai 473 ms. `/api/health` 1909 sampai 2820 ms dan `/api/menus` 2080 sampai 2102 ms, **melewati batas 1000 ms**. 0 error |
| Performa | Lighthouse mobile di domain live | `/` 98, `/login` 93 |

Fungsi server production berjalan di Amerika Serikat bagian timur (`iad1`), sedangkan halaman statis dilayani dari Singapura. Jarak jaringan menjadi dugaan penyebab utama API lambat. Perbaikan yang disarankan: tempatkan fungsi Vercel di region yang sama dengan database (Project Settings > Functions), deploy ulang, lalu ukur lagi.

Belum diuji: Cloudinary, SSO KodeLokal, pembayaran BorderPay, Groq AI, dan push notification, karena membutuhkan kredensial asli. Alur login, pesanan, dan upload juga belum diuji di domain live.

### 4. Bagaimana proses build, deployment, dan rollback direncanakan?

- **Build.** GitHub Actions memeriksa tipe, menjalankan pengujian, dan membuat build production pada setiap pull request.
- **Deployment.** Migration dijalankan dengan `prisma migrate deploy`, lalu merge ke `main` memicu deployment Vercel. Setelah itu `/api/health` dan alur utama dicek.
- **Rollback.** Deployment sebelumnya diaktifkan kembali lewat Instant Rollback di Vercel. Database dicadangkan sebelum migration karena rollback kode tidak mengembalikan schema.

### 5. Ringkasan proyek untuk publikasi

**Masalah.** Banyak orang ingin makan sehat, tetapi sulit menyesuaikan menu dengan kebutuhan kalori dan anggaran harian. Penjual makanan sehat juga membutuhkan tempat untuk mengelola menu dan pesanan.

**Solusi.** Meal-It menggabungkan perencana makan berbantuan AI dengan marketplace makanan sehat. User mendapat rekomendasi menu sesuai tujuan tubuh, alergi, dan anggaran, lalu memesan langsung ke vendor.

**Hasil.** Aplikasi web dengan tiga role (user, vendor, admin), meliputi rencana makan, katalog menu, pemesanan dengan status otomatis, promo, iklan, dan panel admin. Alur utama lulus pengujian end-to-end dan keamanan.

**Manfaat.** User lebih mudah makan sehat sesuai anggaran, sedangkan vendor dapat menjangkau pelanggan dan mengelola pesanan di satu tempat.

## Panduan deployment

### 1. Siapkan layanan

1. PostgreSQL (misalnya Neon). `DATABASE_URL` memakai koneksi pooled, `DIRECT_URL` koneksi langsung.
2. Akun Cloudinary.
3. Opsional sesuai fitur: Groq, KodeLokal, BorderPay, VAPID.

### 2. Isi environment variable di Vercel

Buka Project Settings > Environment Variables, lalu isi sesuai `.env.example`.

| Nama | Catatan |
|---|---|
| `DATABASE_URL`, `DIRECT_URL` | Wajib |
| `AUTH_SECRET` | Wajib, buat dengan `npx auth secret` |
| `AUTH_URL` | Wajib, domain production lengkap dengan `https://` |
| `CLOUDINARY_*` (3 nilai) | Wajib, tanpa ini upload membalas 503 |
| `GROQ_API_KEY` | Fitur AI |
| `KODELOKAL_*` | SSO. Callback: `https://<domain>/api/auth/callback/kodelokal` |
| `BORDERPAY_API_KEY`, `BORDERPAY_WEBHOOK_TOKEN` | Pembayaran. Webhook: `https://<domain>/api/webhook/borderpay` |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_*` | Push notification |
| `ALLOWED_ORIGINS` | Hanya bila API dipakai dari domain lain |

Perubahan variabel baru berlaku setelah deploy ulang.

### 3. Jalankan migration

Cadangkan database dulu. Migration `20261225000000_sync_full_schema` menghapus kolom lama seperti `Menu.ingredients` beserta isinya.

```bash
npx prisma migrate status
npx prisma migrate deploy
```

Jika database lama dibuat dengan `prisma db push`, tabelnya sudah ada dan `migrate deploy` akan gagal. Untuk demo, database baru yang kosong adalah cara paling aman. Jangan jalankan `migrate reset` pada production.

### 4. Deploy

1. Di Vercel, pilih Add New > Project, lalu impor repositori GitHub.
2. Biarkan preset Next.js dan perintah build `npm run build`.
3. Deploy, lalu sesuaikan `AUTH_URL` dengan domain yang didapat dan deploy ulang.
4. Pastikan Deployment Protection tidak menutup domain production.

### 5. Periksa setelah deploy

```bash
curl https://<domain>/api/health
BASE_URL=https://<domain> npm run test:perf
```

Lalu coba manual: daftar vendor, unggah foto menu, daftar user, pesan, dan proses pesanan. Uji E2E otomatis sengaja menolak database selain lokal.

### 6. Rollback

1. Vercel > Deployments > pilih versi sehat terakhir > Instant Rollback.
2. Cek `/api/health`; `version` harus menunjukkan commit versi tersebut.
3. Jika penyebabnya migration, pulihkan cadangan database atau buat migration perbaikan.
4. Perbaiki di branch baru, lalu merge setelah CI lulus.

## Menjalankan pengujian

```bash
npm test
npm run test:security   # server development, database lokal
npm run test:e2e        # server berjalan, database lokal
npm run test:perf
```

Unduh browser uji sekali dengan `npx playwright install chromium`, atau set `PW_CHANNEL=msedge` untuk memakai Edge.

## Kerangka video YouTube (5 sampai 7 menit)

1. Perkenalan kelompok dan masalah (30 detik)
2. Teknologi dan arsitektur (1 menit)
3. Demo user: daftar, rencana makan, pesan menu (1,5 menit)
4. Demo vendor: tambah menu, terima dan selesaikan pesanan (1,5 menit)
5. Demo admin dan pembatasan role (1 menit)
6. Pengujian, deployment, dan penutup (1 menit)

Gunakan akun demo dan jangan tampilkan isi `.env` atau halaman environment variable. Atur visibilitas video ke Publik.
