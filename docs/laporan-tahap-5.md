# Laporan Proyek Tahap 5: Autentikasi, Otorisasi, dan File Storage

**Proyek:** Meal-It
**Stack:** Next.js 16, Auth.js (NextAuth v5), Prisma 7 + PostgreSQL, Cloudinary, Zod

## Checklist

| Kriteria | Bukti utama |
|---|---|
| Login dan token | `src/lib/auth.ts`, `src/lib/auth.config.ts`, `src/lib/validations/auth.ts` |
| Middleware proteksi rute | `src/proxy.ts`, `src/lib/access-policy.ts` |
| Role access | `src/lib/session-guard.ts`, dipakai di `src/app/actions/*` dan `src/app/api/*` |
| Validasi upload | `src/lib/validations/upload.ts`, `src/app/api/upload/route.ts` |
| Storage aman | `src/lib/storage.ts`, `src/lib/storage-key.ts` |

## Jawaban pertanyaan

### 1. Bagaimana alur registrasi, login, logout, dan pengelolaan token atau session?

- **Registrasi.** User mendaftar di `/login`, vendor di `/vendor/register`. Server memvalidasi input dengan Zod: format email, password minimal 8 karakter berisi huruf dan angka. Email yang sudah terdaftar ditolak. Password disimpan sebagai hash bcrypt, dan role ditentukan server, bukan dikirim dari form.
- **Login.** Pengguna masuk dengan email dan password atau lewat SSO KodeLokal (OIDC dengan PKCE dan state). Untuk email dan password, Auth.js membandingkan password dengan hash, lalu membuat token JWT terenkripsi berisi id dan role.
- **Session.** Token disimpan di cookie `HttpOnly` dan `SameSite=Lax`, serta `Secure` pada HTTPS, sehingga tidak bisa dibaca JavaScript. Session berakhir setelah 7 hari tidak aktif. Setiap kali session dibaca di server, role diambil ulang dari database; session akun yang sudah dihapus dibatalkan.
- **Logout.** Halaman `/logout` memanggil `signOut()` di server. Cookie session dihapus dan pengguna diarahkan ke halaman login.

Keterbatasan: JWT bersifat stateless. Logout menghapus cookie di browser itu, tetapi salinan token yang sudah dicuri tetap berlaku sampai kedaluwarsa.

### 2. Bagaimana middleware membatasi akses berdasarkan role?

`src/proxy.ts` berjalan sebelum halaman dan API diproses. Role dari token dicocokkan dengan aturan di `src/lib/access-policy.ts`.

| Rute | Tamu | user | vendor | admin |
|---|---|---|---|---|
| `/dashboard`, `/profile`, `/menus`, `/vendors`, dll. | ke `/login` | boleh | ke portal vendor | ke portal admin |
| `/orders`, `/premium`, `/ai-chat` | ke `/login` | boleh | boleh | boleh |
| `/vendor/*` | ke `/vendor/login` | ke `/dashboard` | boleh | boleh |
| `/admin/*` | ke `/admin/login` | ke `/dashboard` | ke portal vendor | boleh |
| `POST`/`DELETE /api/upload`, `/api/vendor/*`, tulis `/api/menus` | 401 | 403 | boleh | boleh |

Halaman memberi redirect, sedangkan API memberi JSON dengan status `401` (belum login) atau `403` (role tidak sesuai).

### 3. Bagaimana mencegah akses langsung ke rute atau data yang tidak berhak?

Middleware hanya lapis pertama. Pengecekan diulang di server, tepat sebelum data dibaca atau diubah:

- **Role dari database.** `requireRole()` membaca role terbaru, sehingga role yang dicabut langsung tidak berlaku.
- **Kepemilikan.** `requireVendorAccess()` memastikan toko, menu, promo, iklan, pesanan, dan transaksi memang milik vendor yang login. Mengganti ID pada request menghasilkan penolakan.
- **Identitas dari session.** Pengirim review diambil dari session, bukan dari `userId` kiriman browser.
- **Pembatasan field.** Zod membuang field di luar skema. Vendor tidak bisa menyisipkan `plan: "PREMIUM"` atau `isVerified: true` saat mengubah profil.
- **Data sensitif.** Hash password tidak ikut dalam hasil query secara default.
- **Endpoint setup admin.** `/api/setup-admin` mati kecuali secret di environment diisi, dan tidak bisa mengubah akun yang sudah ada.

### 4. Bagaimana file upload divalidasi berdasarkan ukuran, tipe, dan nama file?

Validasi dijalankan di browser agar pesan cepat muncul, lalu diulang di server sebagai penentu.

| Aspek | Aturan | Status bila gagal |
|---|---|---|
| Ukuran | Tidak kosong, maksimal 4 MB | 400 / 413 |
| Tipe | Hanya JPG, PNG, WebP. Ekstensi, MIME, dan magic bytes isi file harus cocok | 415 |
| Nama | Maksimal 150 karakter, tanpa `/`, `\`, `..`, atau karakter kontrol | 400 |
| Ekstensi ganda | Nama seperti `foto.php.jpg` ditolak | 415 |

SVG tidak diterima karena dapat memuat skrip. File HTML yang diganti namanya menjadi `.png` juga ditolak, karena isinya diperiksa.

### 5. Bagaimana file disimpan, diakses, dan dihapus secara aman?

- **Disimpan.** File masuk ke Cloudinary dengan key `mealit/<id pemilik>/<kategori>/<uuid>.<ext>`. Nama asli tidak dipakai, sehingga file tidak saling menimpa dan namanya tidak bisa ditebak. API secret hanya ada di server. Gambar di-encode ulang, dibatasi 1600 px, dan metadata seperti lokasi GPS dibuang. Saat development tanpa Cloudinary, file disimpan di `storage/uploads`, di luar folder `public`.
- **Diakses.** Gambar menu, logo, banner, dan iklan memang konten publik, jadi dibaca lewat URL HTTPS dari CDN. File lokal disajikan `/api/files/*` yang hanya menerima key berpola valid, sehingga path traversal ditolak, dan mengirim header `nosniff`.
- **Dihapus.** Hanya pemilik atau admin yang bisa menghapus (`403` untuk orang lain). File yang masih dipakai data tidak bisa dihapus (`409`). Saat gambar diganti atau menu dan iklan dihapus, file lama dibersihkan otomatis bila tidak dipakai data lain.

## Pengujian

| Perintah | Cakupan | Hasil |
|---|---|---|
| `npm test` | Validasi menu, upload, key storage, aturan akses | 24 lulus |
| `npm run test:security` | Login, logout, role, upload, hapus file, kepemilikan | 12 lulus |
| `npm run test:api` | Smoke test API Tahap 4 | 7 lulus, 1 dilewati (butuh `SESSION_COOKIE`) |
| `npx tsc --noEmit` | Pemeriksaan tipe | Lulus |

`test:security` membutuhkan `npm run dev` dan database lokal. Pengujian file memakai penyimpanan lokal. Upload ke Cloudinary dan login SSO belum diuji karena membutuhkan kredensial asli.

## Environment variable

| Nama | Kegunaan |
|---|---|
| `DATABASE_URL`, `DIRECT_URL` | Koneksi PostgreSQL |
| `AUTH_SECRET`, `AUTH_URL` | Enkripsi token dan URL aplikasi |
| `KODELOKAL_CLIENT_ID`, `KODELOKAL_CLIENT_SECRET` | Login SSO |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | Penyimpanan file, wajib di produksi |
| `SETUP_ADMIN_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Hanya saat membuat admin pertama, lalu hapus |

Tahap ini tidak menambah migration database.
