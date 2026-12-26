# Laporan Proyek — Tahap 4 (Meal-It)

**Nama Proyek:** Meal-It — Aplikasi Meal Planner & Marketplace Makanan Sehat
**Repo:** https://github.com/nabssku/Meal_It
**Repo hasil kerja (fork):** https://github.com/bilazhara/Meal_It
**Deployment:** https://meal-it-mu.vercel.app
**Stack:** Next.js 16 (App Router, TypeScript), Prisma 7 + PostgreSQL (Neon), Auth.js (NextAuth v5), Cloudinary, Zod, Vercel
**Tanggal laporan:** 25 Desember 2026

> **Versi final PDF:** [`docs/laporan-tahap-4.pdf`](./laporan-tahap-4.pdf) (17 halaman, cover Kelompok MENE Y, seluruh pengujian memakai hasil nyata). Dokumen Markdown ini adalah sumber isi; bagian screenshot pada draft digantikan gambar respons aktual di PDF final.

---

## Ringkasan Pemenuhan Checklist Tahap 4

| # | Checklist | Status | Bukti Utama |
|---|---|---|---|
| 1 | ERD | Selesai | `docs/erd/ERD.md` (Mermaid, 21 model) dan `docs/erd/mealit.dbml` (siap diimpor ke dbdiagram.io) |
| 2 | Migration dan model | Selesai | `prisma/schema.prisma` (21 model) + `prisma/migrations/20260602055832_init_full_schema` + `prisma/migrations/20261225000000_sync_full_schema` |
| 3 | REST endpoint | Selesai | `/api/menus`, `/api/menus/[id]`, ditambah endpoint existing (`/api/reviews`, `/api/orders/[id]/track`, `/api/vendor/*`, `/api/webhook/borderpay`, dll). Dokumentasi di `docs/API.md` |
| 4 | CRUD lengkap | Selesai | `GET`/`POST /api/menus`, `GET`/`PATCH`/`DELETE /api/menus/[id]` dengan autentikasi, otorisasi kepemilikan, dan aturan bisnis |
| 5 | Validasi input dan API testing | Selesai | Validasi Zod (`src/lib/validations/menu.ts`), format error konsisten (`src/lib/api.ts`), unit test 11/11 lulus, smoke test & Postman collection (`docs/API_TESTING.md`, `docs/postman/...`, `docs/api/menus.http`) |

---

## 1. ERD (Entity Relationship Diagram)

ERD dibuat dari `prisma/schema.prisma` aktual (21 model) sehingga sinkron dengan kode.

**File:**
- `docs/erd/ERD.md` — diagram Mermaid + tabel ringkasan relasi
- `docs/erd/mealit.dbml` — format DBML untuk dbdiagram.io (bisa diekspor PNG/PDF)

**Relasi utama:**

| Relasi | Kardinalitas | Keterangan |
|---|---|---|
| User – Vendor | 1 : 1 | `Vendor.userId` unique |
| Vendor – Menu | 1 : N | vendor menjual banyak menu |
| User – Order / Vendor – Order | 1 : N / 1 : N | user memesan ke vendor |
| Order – OrderItem | 1 : N | detail item pesanan |
| Menu – OrderItem | 1 : N | menu yang dipesan |
| Order – OrderStatusLog | 1 : N | riwayat status (cascade) |
| Order – Promotion | N : 1 (opsional) | promo yang dipakai (`SetNull`) |
| User – Review / Vendor – Review | 1 : N | ulasan user terhadap vendor |
| Vendor – Promotion | 1 : N | unique `(vendorId, code)` |
| User – MealPlan – MealPlanItem – Menu | 1 : N : N : 1 | rencana makan harian |
| Vendor – MealPlanPackage – MealPlanPackageItem – Menu | 1 : N : N : 1 | paket rencana makan |
| User – WalletLog | 1 : N | mutasi saldo dompet |
| Vendor – Advertisement | 1 : N | iklan vendor (cascade) |
| Vendor – VendorSubscription | 1 : N | langganan vendor premium (cascade) |
| User – UserPremiumSubscription | 1 : N | langganan user premium (cascade) |
| User – PushSubscription | 1 : N | web push (cascade) |
| Account / Session – User | N : 1 | autentikasi NextAuth |
| SubscriptionPricing, UserPremiumPricing | mandiri | tabel konfigurasi harga |

**Screenshot ERD:**
> `[Tempel screenshot ERD di sini — buka docs/erd/ERD.md di VSCode/GitHub atau impor docs/erd/mealit.dbml ke dbdiagram.io lalu export PNG]`

---

## 2. Migration dan Model

### Schema Prisma
`prisma/schema.prisma` mendefinisikan **21 model**:
`User`, `Account`, `Session`, `Vendor`, `Menu`, `MealPlanPackage`, `MealPlanPackageItem`, `Order`, `OrderItem`, `OrderStatusLog`, `Review`, `Promotion`, `MealPlan`, `MealPlanItem`, `WalletLog`, `Advertisement`, `VendorSubscription`, `SubscriptionPricing`, `PushSubscription`, `UserPremiumSubscription`, `UserPremiumPricing`.

### Masalah sebelumnya
Repo hanya punya satu migration (`20260602055832_init_full_schema`) yang membuat 8 tabel (`User`, `Account`, `Session`, `Menu`, `Vendor`, `MealPlan`, `MealPlanItem`, `WalletLog`) dan belum memuat 13 model serta kolom lain yang ada di schema (misal `Menu.isAvailable`, `Menu.stock`, `Menu.category`, `Vendor.userId`, kolom premium, dll). Akibatnya migration tidak sinkron dengan schema/model.

### Perbaikan
1. Migration lama dipertahankan sebagai baseline (tidak diubah agar riwayat tetap).
2. Ditambahkan migration lanjutan `prisma/migrations/20261225000000_sync_full_schema/migration.sql` yang berisi:
   - penambahan kolom yang belum ada pada `User`, `Vendor`, `Menu`, `MealPlanItem`
   - penghapusan kolom usang `Menu.ingredients` (tidak ada di schema)
   - pembuatan 13 tabel baru: `MealPlanPackage`, `MealPlanPackageItem`, `Order`, `OrderItem`, `OrderStatusLog`, `Review`, `Promotion`, `Advertisement`, `VendorSubscription`, `SubscriptionPricing`, `PushSubscription`, `UserPremiumSubscription`, `UserPremiumPricing`
   - unique index (`Order.paymentOrderId`, `Promotion(vendorId, code)`, `VendorSubscription.orderId`, `PushSubscription.endpoint`, `UserPremiumSubscription.orderId`, `Vendor.userId`, `MealPlanItem.pickupCode`) dan foreign key sesuai relasi schema
3. Migration dihasilkan dengan `prisma migrate diff` dari schema baseline ke `prisma/schema.prisma`, sehingga gabungan kedua migration = schema penuh.

### Cara menerapkan migration
Pada database PostgreSQL/Neon yang masih kosong:

```bash
npm install
npx prisma migrate deploy   # menjalankan kedua migration
npx prisma generate
```

Jika database development sudah pernah di-`db push` dan berisi data uji, reset dulu:

```bash
npx prisma migrate reset
```

Jika koneksi Neon timeout dari Asia, jalankan dengan:

```bash
$env:NODE_OPTIONS="--no-network-family-autoselection"
```

> `prisma.config.ts` membaca env `DIRECT_URL` untuk migration. `DATABASE_URL` dipakai runtime aplikasi.

**Screenshot bukti:**
> `[Tempel screenshot output npx prisma migrate deploy / npx prisma migrate status dan npx prisma generate]`

---

## 3. REST Endpoint

Dokumentasi lengkap ada di `docs/API.md`.

### Endpoint baru (resource Menu)

| Method | Path | Auth | Fungsi | Sukses | Error |
|---|---|---|---|---|---|
| GET | `/api/menus` | publik | List menu + filter (`vendorId`, `category`, `search`, `available`, `limit`) | 200 | 400, 500 |
| POST | `/api/menus` | vendor / admin | Tambah menu | 201 | 400, 401, 403, 404, 409, 500 |
| GET | `/api/menus/[id]` | publik | Detail menu | 200 | 400, 404, 500 |
| PATCH | `/api/menus/[id]` | vendor pemilik / admin | Ubah sebagian field menu | 200 | 400, 401, 403, 404, 409, 500 |
| DELETE | `/api/menus/[id]` | vendor pemilik / admin | Hapus menu | 204 | 401, 403, 404, 409, 500 |

Implementasi:
- `src/app/api/menus/route.ts` — `GET`, `POST`
- `src/app/api/menus/[id]/route.ts` — `GET`, `PATCH`, `DELETE`
- `src/lib/api.ts` — helper respons/error & mapping error Prisma
- `src/lib/validations/menu.ts` — skema Zod

### Endpoint existing (dipertahankan)

| Method | Path | Auth | Fungsi |
|---|---|---|---|
| GET/POST | `/api/auth/[...nextauth]` | — | Handler Auth.js |
| GET | `/api/reviews/[vendorId]` | publik | List review + rata-rata rating vendor |
| POST | `/api/reviews` | user | Buat/ubah review + update rating vendor |
| GET | `/api/orders/[id]/track` | pemilik order / vendor | Tracking status order |
| GET | `/api/vendor/profile` | vendor | Profil vendor milik user login |
| GET | `/api/vendor/id` | vendor | ID vendor milik user login |
| GET | `/api/vendor/ads` | publik | Daftar iklan vendor |
| GET | `/api/user/profile-status` | user | Cek kelengkapan profil |
| POST | `/api/upload` | publik | Upload gambar ke Cloudinary |
| POST | `/api/ai-chat` | user | Chat AI meal planner |
| POST | `/api/webhook/borderpay` | token webhook | Webhook pembayaran |

### Format error konsisten

```json
{
  "error": "Data yang dikirim tidak valid.",
  "code": "VALIDATION_ERROR",
  "details": [
    { "field": "price", "message": "Harga tidak boleh negatif." }
  ]
}
```

Kode status: `200`, `201`, `204`, `400`, `401`, `403`, `404`, `409`, `500`.
Mapping error Prisma/PostgreSQL: `P2002`/`23505 → 409 DUPLICATE`, `P2025 → 404 NOT_FOUND`, `P2003`/`23001`/`23503 → 409 RELATION_CONFLICT`, `P2000`/`22001 → 400 VALIDATION_ERROR`, lainnya `500 INTERNAL_SERVER_ERROR`. Pemetaan SQLSTATE ini diperlukan karena Prisma 7 dengan `@prisma/adapter-pg` dapat melempar `DriverAdapterError` alih-alih `PrismaClientKnownRequestError`.

**Screenshot bukti:**
> `[Tempel screenshot struktur folder src/app/api/menus dan/atau respons Postman]`

---

## 4. CRUD Lengkap

Resource **Menu** dipilih karena merupakan entitas inti vendor dan mencakup relasi ke `OrderItem`, `MealPlanItem`, dan `MealPlanPackageItem`.

### Alur & aturan
1. **Create (`POST /api/menus`)**
   - Wajib login (session Auth.js). Role harus `vendor` atau `admin`.
   - Vendor: `vendorId` otomatis diambil dari profil vendor milik `session.user.id`. Paket `FREE` dibatasi maksimal 5 menu (`403 FORBIDDEN`).
   - Admin: wajib mengirim `vendorId` di body; divalidasi keberadaannya (`404` bila tidak ada).
   - Respons `201 Created` dengan `{ menu }` (termasuk ringkasan vendor).
2. **Read list (`GET /api/menus`)**
   - Publik, mendukung filter `vendorId`, `category`, `search` (nama/deskripsi, case-insensitive), `available=true|false`, dan `limit` 1–100 (default 50).
   - Respons `200 OK` `{ menus, total }`.
3. **Read detail (`GET /api/menus/[id]`)**
   - Publik; `200` dengan `{ menu }` atau `404 Not Found`.
4. **Update (`PATCH /api/menus/[id]`)**
   - Wajib login role `vendor`/`admin`.
   - Vendor hanya boleh mengubah menu miliknya sendiri (`403 FORBIDDEN`), admin boleh semua.
   - Semua field opsional, minimal satu field harus dikirim (body `{}` → `400`).
   - Respons `200 OK` dengan `{ menu }`.
5. **Delete (`DELETE /api/menus/[id]`)**
   - Wajib login; vendor hanya menu sendiri, admin semua.
   - Respons `204 No Content`.
   - Bila menu masih direferensikan `OrderItem`/`MealPlanItem`/`MealPlanPackageItem`, Prisma `P2003` dipetakan ke `409 RELATION_CONFLICT`.

### Matriks CRUD

| Operasi | Endpoint | Auth | Status sukses | Status gagal utama |
|---|---|---|---|---|
| Create | `POST /api/menus` | vendor/admin | 201 | 400, 401, 403, 404, 409 |
| Read (list) | `GET /api/menus` | publik | 200 | 400, 500 |
| Read (detail) | `GET /api/menus/[id]` | publik | 200 | 404, 500 |
| Update | `PATCH /api/menus/[id]` | pemilik/admin | 200 | 400, 401, 403, 404, 409 |
| Delete | `DELETE /api/menus/[id]` | pemilik/admin | 204 | 401, 403, 404, 409 |

**Screenshot bukti (Postman/terminal):**
> - `[POST /api/menus → 201]`
> - `[GET /api/menus/{id} → 200]`
> - `[PATCH /api/menus/{id} → 200]`
> - `[DELETE /api/menus/{id} → 204]`
> - `[GET /api/menus/{id} setelah delete → 404]`

---

## 5. Validasi Input dan API Testing

### Validasi input (Zod)
File: `src/lib/validations/menu.ts`

- **Create body**:
  - `name`: wajib, string 1–120 karakter
  - `price`, `calories`, `protein`: wajib, bilangan bulat ≥ 0 (string angka dikonversi via `z.coerce.number`)
  - `fat`, `carbs`, `stock`: opsional, bilangan bulat ≥ 0 atau `null`
  - `description`: opsional, maks 1000 karakter
  - `image`: opsional, maks 500 karakter
  - `tags`: opsional array string (maks 20 item, tiap tag 1–40 karakter), default `[]`
  - `isAvailable`: opsional boolean, default `true`
  - `category`: opsional, maks 50 karakter
  - `vendorId`: opsional untuk vendor, wajib untuk admin
- **Update body**: `partial()` dari field create (tanpa `vendorId`), default tidak ikut disuntikkan.
- **Query**: `vendorId`, `category`, `search` (maks 100), `available` enum `true|false`, `limit` int 1–100.
- **Error validasi**: `400` dengan `code: "VALIDATION_ERROR"` dan `details: [{ field, message }]`.
- **JSON rusak**: `400` dengan `code: "INVALID_JSON"`.
- **Auth**: `401 UNAUTHORIZED` bila belum login; `403 FORBIDDEN` bila role/kepemilikan tidak sesuai.

### Artefak & cara testing

| Jenis | File / perintah | Keterangan |
|---|---|---|
| Unit test validasi (tanpa DB) | `npm test` → `tests/menu-validation.test.mjs` | 11 test: create/patch/query valid & invalid, koersi angka, default, format issue |
| Smoke test API (server jalan) | `npm run test:api` → `tests/api-smoke.mjs` | Uji publik/validasi/auth; jika `SESSION_COOKIE` diisi, uji CRUD penuh create→read→update→delete |
| Postman Collection | `docs/postman/MealIt-Stage4.postman_collection.json` | 4 folder: Read, CRUD, Auth & validasi, Endpoint existing; berisi `pm.test` |
| HTTP file | `docs/api/menus.http` | Alternatif VSCode REST Client / JetBrains HTTP Client |
| Panduan lengkap | `docs/API_TESTING.md` | Langkah persiapan, daftar 18 skenario, tabel hasil yang diharapkan |

### Langkah menjalankan

```bash
# 1) Siapkan .env (DATABASE_URL, DIRECT_URL, auth, dll) lalu migration
npm install
npx prisma migrate deploy
npx prisma generate

# 2) Unit test validasi
npm test

# 3) Jalankan dev server
npm run dev

# 4) Di terminal lain: smoke test API
# PowerShell
$env:BASE_URL="http://localhost:3000"
# opsional: cookie sesi vendor/admin untuk test CRUD lengkap
$env:SESSION_COOKIE="authjs.session-token=ISI_COOKIE"
npm run test:api
```

### Hasil uji yang sudah dijalankan di lingkungan pengembangan

| Pemeriksaan | Hasil |
|---|---|
| `npm test` (unit test validasi Zod) | **11 lulus, 0 gagal** |
| `npx tsc --noEmit` | **lulus tanpa error** |
| `npx eslint` pada file baru/terubah | **lulus tanpa error** |
| Validasi JSON Postman collection | **valid** |
| `npx prisma generate` | **berhasil** |

### Skenario pengujian API (ringkasan)

| # | Skenario | Request | Status |
|---|---|---|---|
| 1 | List menu | `GET /api/menus` | 200 |
| 2 | Filter + pencarian | `GET /api/menus?search=nasi&available=true&limit=10` | 200 |
| 3 | Limit di luar batas | `GET /api/menus?limit=999` | 400 |
| 4 | Query `available` salah | `GET /api/menus?available=maybe` | 400 |
| 5 | Detail menu tidak ada | `GET /api/menus/does-not-exist` | 404 |
| 6 | Tambah tanpa login | `POST /api/menus` tanpa cookie | 401 |
| 7 | Tambah menu valid | `POST /api/menus` dengan sesi vendor/admin | 201 |
| 8 | Tambah menu invalid | `POST /api/menus` `{ name: "", price: -1000, calories: "abc" }` | 400 |
| 9 | Detail menu berhasil | `GET /api/menus/{id}` | 200 |
| 10 | Ubah menu valid | `PATCH /api/menus/{id}` `{ price: 18000, isAvailable: false }` | 200 |
| 11 | Ubah menu invalid | `PATCH /api/menus/{id}` `{ price: -1 }` | 400 |
| 12 | Body kosong | `PATCH /api/menus/{id}` `{}` | 400 |
| 13 | JSON rusak | `PATCH /api/menus/{id}` `{invalid` | 400 `INVALID_JSON` |
| 14 | Hapus menu | `DELETE /api/menus/{id}` | 204 |
| 15 | Detail setelah dihapus | `GET /api/menus/{id}` | 404 |
| 16 | Hapus menu yang dipakai order | `DELETE /api/menus/{id}` | 409 `RELATION_CONFLICT` |
| 17 | Webhook tanpa token | `POST /api/webhook/borderpay` | 401 |
| 18 | Review vendor tidak ada | `GET /api/reviews/tidak-ada` | 200 `{ reviews: [], avgRating: 0, totalReviews: 0 }` |

**Screenshot bukti yang perlu ditempel:**
> - `[npm test — 11 pass]`
> - `[GET /api/menus → 200]`
> - `[GET /api/menus?limit=999 → 400 VALIDATION_ERROR]`
> - `[GET /api/menus/does-not-exist → 404 NOT_FOUND]`
> - `[POST /api/menus tanpa sesi → 401 UNAUTHORIZED]`
> - `[POST /api/menus body invalid → 400 details]`
> - `[POST /api/menus valid → 201]`
> - `[PATCH valid → 200 & PATCH invalid → 400]`
> - `[DELETE → 204]`

---

## 6. Catatan Teknis & Rekomendasi

- Endpoint `/api/setup-admin` masih ada di repo dan bersifat sementara; sebaiknya dihapus/dinonaktifkan sebelum produksi karena memakai secret/password di kode.
- Autentikasi API memakai session cookie Auth.js. Untuk pengujian Postman, login lewat aplikasi lalu salin cookie `authjs.session-token` (atau `__Secure-authjs.session-token` di HTTPS) ke Postman.
- Untuk test CRUD dengan sesi vendor, akun harus memiliki profil `Vendor`. Akun admin dapat membuat menu untuk vendor mana pun dengan menyertakan `vendorId`.
- Folder `.env*` di-.gitignore; jangan commit kredensial database/auth/Cloudinary.

## 7. Link & Identitas (isi sebelum dikumpulkan)

- Nama: `[ISI NAMA LENGKAP]`
- NIM: `[ISI NIM]`
- Kelas: `[ISI KELAS]` (opsional)
- Link repo hasil kerja (fork): https://github.com/bilazhara/Meal_It
- Link deployment: https://meal-it-mu.vercel.app
- Link ERD (Mermaid di GitHub): https://github.com/bilazhara/Meal_It/blob/main/docs/erd/ERD.md
- Link ERD (DBML / dbdiagram.io): https://github.com/bilazhara/Meal_It/blob/main/docs/erd/mealit.dbml
- Link Postman collection: https://github.com/bilazhara/Meal_It/blob/main/docs/postman/MealIt-Stage4.postman_collection.json
- Link dokumentasi API: https://github.com/bilazhara/Meal_It/blob/main/docs/API.md
- Link panduan testing: https://github.com/bilazhara/Meal_It/blob/main/docs/API_TESTING.md
