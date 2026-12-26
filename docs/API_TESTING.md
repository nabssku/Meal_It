# Panduan & Bukti API Testing — Tahap 4

Ada tiga cara testing yang disediakan di repo ini:

1. **Unit test validasi (tanpa database)** — `npm test`
2. **Smoke test API ke server yang berjalan** — `npm run test:api`
3. **Postman Collection** — `docs/postman/MealIt-Stage4.postman_collection.json`

---

## 1. Unit test validasi

Menjalankan skema Zod dan helper format error tanpa perlu koneksi database:

```bash
npm test
```

File: `tests/menu-validation.test.mjs`

Yang diuji:
- payload create valid + default (`tags: []`, `isAvailable: true`)
- koersi string angka (`"18000"` → `18000`)
- penolakan field wajib kosong, harga/stok negatif, angka tidak valid
- `PATCH` bersifat partial dan tidak menyuntikkan default (field lain tidak ikut berubah)
- query `available` harus `true`/`false`, `limit` 1–100
- format issue: `{ field, message }`

## 2. Smoke test API (butuh server jalan)

Siapkan database (misal Neon dev), salin `.env`, lalu jalankan:

```bash
npm run dev
```

Di terminal lain (PowerShell):

```powershell
$env:BASE_URL = "http://localhost:3000"
# Opsional, isi cookie sesi vendor/admin agar test CRUD berjalan:
$env:SESSION_COOKIE = "authjs.session-token=ISI_COOKIE"
npm run test:api
```

File: `tests/api-smoke.mjs`

Tanpa `SESSION_COOKIE`, script tetap menguji:
- `GET /api/menus` → 200
- `GET /api/menus?limit=999` → 400 (`VALIDATION_ERROR`)
- `GET /api/menus?available=maybe` → 400
- `GET /api/menus/tidak-ada` → 404
- `POST /api/menus` tanpa cookie → 401
- `POST /api/webhook/borderpay` tanpa token → 401
- `GET /api/reviews/tidak-ada` → 200 (`reviews: []`)

Dengan `SESSION_COOKIE` milik vendor/admin, script juga menguji alur penuh:
`POST` (201) → `GET detail` (200) → `PATCH` (200) → `PATCH` invalid (400) → `DELETE` (204) → `GET` (404).

## 3. Postman Collection

Import file `docs/postman/MealIt-Stage4.postman_collection.json` ke Postman.

1. Ubah collection variable `baseUrl` (default `http://localhost:3000`).
2. Untuk request yang butuh login (`POST/PATCH/DELETE /api/menus`):
   - login dulu ke aplikasi lewat browser (misal `http://localhost:3000/login`), atau jalankan request login di Postman;
   - copy cookie `authjs.session-token` (atau `__Secure-authjs.session-token` saat HTTPS) ke Cookie header / cookie jar Postman;
   - pastikan akun yang dipakai adalah **vendor** yang punya profil vendor, atau **admin**.
3. Jalankan folder **1. Menus — Read** (publik), lalu **2. Menus — CRUD** (butuh sesi), lalu **3. Menus — Validasi & Auth**.
4. Collection sudah berisi script `pm.test` untuk mengecek status code dan isi respons. Variable `menuId` terisi otomatis dari respons `POST`.

Alternatif tanpa Postman: file `docs/api/menus.http` (VSCode REST Client / JetBrains HTTP Client).

---

## Tabel skenario pengujian & hasil yang diharapkan

| # | Skenario | Request | Status | Respons yang diharapkan |
|---|---|---|---|---|
| 1 | List menu | `GET /api/menus` | 200 | `{ menus: [...], total: n }` |
| 2 | Filter list | `GET /api/menus?search=nasi&available=true&limit=10` | 200 | hanya menu cocok |
| 3 | Limit di luar batas | `GET /api/menus?limit=999` | 400 | `error`, `code: VALIDATION_ERROR`, `details` |
| 4 | Nilai query salah | `GET /api/menus?available=maybe` | 400 | `code: VALIDATION_ERROR` |
| 5 | Detail tidak ada | `GET /api/menus/does-not-exist` | 404 | `error: "Menu tidak ditemukan."`, `code: NOT_FOUND` |
| 6 | Tambah menu tanpa login | `POST /api/menus` | 401 | `code: UNAUTHORIZED` |
| 7 | Tambah menu valid (vendor/admin) | `POST /api/menus` | 201 | `{ menu: { id, ... } }` |
| 8 | Tambah menu invalid | `POST /api/menus` body `{ name: "", price: -1000, calories: "abc" }` | 400 | `details` berisi field `name`, `price`, `calories` |
| 9 | Detail menu berhasil | `GET /api/menus/{id}` | 200 | `{ menu: {...} }` |
| 10 | Ubah menu valid | `PATCH /api/menus/{id}` body `{ price: 18000, isAvailable: false }` | 200 | nilai berubah |
| 11 | Ubah menu invalid | `PATCH /api/menus/{id}` body `{ price: -1 }` | 400 | `details` field `price` |
| 12 | Body kosong | `PATCH /api/menus/{id}` body `{}` | 400 | minimal satu field |
| 13 | JSON rusak | `PATCH /api/menus/{id}` body `{invalid` | 400 | `code: INVALID_JSON` |
| 14 | Hapus menu | `DELETE /api/menus/{id}` | 204 | body kosong |
| 15 | Detail setelah dihapus | `GET /api/menus/{id}` | 404 | `code: NOT_FOUND` |
| 16 | Hapus menu yang dipakai order | `DELETE /api/menus/{id}` | 409 | `code: RELATION_CONFLICT` |
| 17 | Webhook tanpa token | `POST /api/webhook/borderpay` | 401 | `error: "Unauthorized"` |
| 18 | Review vendor tidak ada | `GET /api/reviews/tidak-ada` | 200 | `{ reviews: [], avgRating: 0, totalReviews: 0 }` |

> Untuk bukti laporan: ambil screenshot Postman/terminal untuk minimal skenario 1, 3, 5, 6, 7, 8, 10, 11, 14, 15 (sukses + error + auth + validasi + not found).
