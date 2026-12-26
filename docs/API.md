# Dokumentasi REST API — Meal-It (Tahap 4)

Base URL lokal: `http://localhost:3000`

## Konvensi

- Format data: JSON (`Content-Type: application/json`).
- Autentikasi memakai session cookie Auth.js (`authjs.session-token` / `__Secure-authjs.session-token`). Endpoint yang butuh login mengecek `auth()` dari server.
- Role pengguna: `user`, `vendor`, `admin` (`session.user.role`).
- Format error konsisten:

```json
{
  "error": "Pesan error yang bisa dibaca manusia",
  "code": "VALIDATION_ERROR",
  "details": [{ "field": "price", "message": "Harga tidak boleh negatif." }]
}
```

`code` dan `details` bersifat opsional (misalnya detail hanya ada pada error validasi).

- Format sukses: objek JSON sesuai resource (`{ "menus": [...], "total": 2 }`, `{ "menu": {...} }`), atau `204 No Content` untuk delete.
- Status code yang dipakai: `200`, `201`, `204`, `400`, `401`, `403`, `404`, `409`, `500`.

## Mapping error Prisma/PostgreSQL (`src/lib/api.ts`)

Prisma 7 dengan `@prisma/adapter-pg` dapat melempar `DriverAdapterError` yang membawa SQLSTATE PostgreSQL pada `cause.originalCode`. Karena itu `handleRouteError` memetakan kode Prisma sekaligus SQLSTATE berikut:

| Kode Prisma | SQLSTATE PostgreSQL | HTTP | `code` | Arti |
|---|---|---|---|---|
| `P2002` | `23505` (unique_violation) | 409 | `DUPLICATE` | Melanggar unique constraint |
| `P2025` | — | 404 | `NOT_FOUND` | Record tidak ditemukan |
| `P2003` | `23001` (restrict_violation), `23503` (foreign_key_violation) | 409 | `RELATION_CONFLICT` | Masih direferensikan data lain |
| `P2000` | `22001` (string_data_right_truncation) | 400 | `VALIDATION_ERROR` | Nilai terlalu panjang |
| lainnya | lainnya | 500 | `INTERNAL_SERVER_ERROR` | Error server (detail tidak dibocorkan) |

---

## Endpoint Menu (baru — CRUD lengkap)

File: `src/app/api/menus/route.ts` dan `src/app/api/menus/[id]/route.ts`
Validasi: `src/lib/validations/menu.ts` (Zod)

### 1. `GET /api/menus` — daftar menu (publik)

Query parameter (opsional):

| Param | Tipe | Keterangan |
|---|---|---|
| `vendorId` | string | Filter menu milik vendor tertentu |
| `category` | string | Filter kategori (case-insensitive) |
| `search` | string (maks 100) | Cari di `name` atau `description` (case-insensitive) |
| `available` | `true` / `false` | Filter ketersediaan menu |
| `limit` | integer 1–100 | Batas jumlah data (default 50) |

**Sukses `200 OK`**

```json
{
  "menus": [
    {
      "id": "cm...",
      "name": "Nasi Ayam Geprek",
      "price": 18000,
      "calories": 520,
      "protein": 28,
      "isAvailable": true,
      "vendor": { "id": "...", "name": "Warung Sehat", "city": "Bandung", "rating": 4.5, "isActive": true }
    }
  ],
  "total": 1
}
```

**Error:** `400 VALIDATION_ERROR` bila query tidak valid (misal `limit=999`, `available=maybe`).

---

### 2. `POST /api/menus` — tambah menu

Butuh login dengan role `vendor` atau `admin`.

- `vendor`: `vendorId` diambil otomatis dari `session.user.id`; paket `FREE` dibatasi maksimal 5 menu (`403`).
- `admin`: wajib mengisi `vendorId` di body.

**Body**

```json
{
  "name": "Nasi Ayam Geprek",
  "description": "Nasi, ayam geprek, sambal bawang",
  "price": 18000,
  "calories": 520,
  "protein": 28,
  "fat": 18,
  "carbs": 60,
  "image": "https://res.cloudinary.com/.../menu.jpg",
  "tags": ["Pedas", "HighProtein"],
  "isAvailable": true,
  "stock": 20,
  "category": "tinggi protein"
}
```

| Field | Aturan |
|---|---|
| `name` | wajib, string 1–120 karakter |
| `price`, `calories`, `protein` | wajib, bilangan bulat ≥ 0 (string angka dikonversi otomatis) |
| `fat`, `carbs` | opsional, bilangan bulat ≥ 0 atau `null` |
| `description` | opsional, maks 1000 karakter |
| `image` | opsional, maks 500 karakter |
| `tags` | opsional, array string (maks 20 item, tiap tag 1–40 karakter), default `[]` |
| `isAvailable` | opsional boolean, default `true` |
| `stock` | opsional, bilangan bulat ≥ 0 |
| `category` | opsional, maks 50 karakter |
| `vendorId` | opsional untuk vendor; wajib untuk admin |

**Sukses `201 Created`** → `{ "menu": { ... } }`

**Error:** `400 VALIDATION_ERROR`, `401 UNAUTHORIZED`, `403 FORBIDDEN`, `404 NOT_FOUND` (vendor tidak ditemukan), `409 DUPLICATE`.

---

### 3. `GET /api/menus/[id]` — detail menu (publik)

**Sukses `200 OK`** → `{ "menu": { ..., "vendor": { ... } } }`
**Error:** `404 NOT_FOUND` bila menu tidak ada.

---

### 4. `PATCH /api/menus/[id]` — ubah menu

Butuh login role `vendor` (hanya menu miliknya sendiri) atau `admin`.

**Body:** semua field opsional (sama seperti `POST` tanpa `vendorId`), minimal satu field harus diisi.

Contoh:

```json
{ "price": 18000, "isAvailable": false }
```

**Sukses `200 OK`** → `{ "menu": { ... } }`

**Error:** `400 VALIDATION_ERROR` (field tidak valid / body kosong / JSON rusak), `401 UNAUTHORIZED`, `403 FORBIDDEN` (bukan pemilik menu), `404 NOT_FOUND`.

---

### 5. `DELETE /api/menus/[id]` — hapus menu

Butuh login role `vendor` (hanya menu miliknya) atau `admin`.

**Sukses `204 No Content`** (tanpa body).
**Error:** `401`, `403`, `404`, `409 RELATION_CONFLICT` bila menu masih dipakai di `OrderItem` / `MealPlanItem` / `MealPlanPackageItem`.

---

## Endpoint lain yang sudah ada

| Method & Path | Auth | Fungsi | Status |
|---|---|---|---|
| `GET/POST /api/auth/[...nextauth]` | — | Auth.js handlers | 200/302 |
| `GET /api/reviews/[vendorId]` | publik | List review + rata-rata rating vendor | 200, 400 |
| `POST /api/reviews` | user | Buat/ubah review (upsert) + recalculate rating vendor | 200/201, 400, 401 |
| `GET /api/orders/[id]/track` | pemilik order/vendor | Tracking order | 200, 401, 404 |
| `GET /api/vendor/profile`, `GET /api/vendor/id` | vendor | Profil / id vendor milik user login | 200, 401, 404 |
| `GET /api/vendor/ads?vendorId=` | vendor pemilik / admin | List iklan vendor | 200, 400, 401, 403, 500 |
| `GET /api/user/profile-status` | user | Cek kelengkapan profil | 200, 401 |
| `POST /api/upload` | vendor / admin | Upload gambar JPG/PNG/WebP maks. 4 MB (multipart: `file`, `category` = `menu`, `logo`, `banner`, `ad`) | 201, 400, 401, 403, 413, 415, 503 |
| `DELETE /api/upload` | pemilik file / admin | Hapus file `{ "url": "..." }` yang tidak dipakai data | 204, 400, 401, 403, 409 |
| `GET /api/files/[...key]` | publik | File dari penyimpanan lokal (development) | 200, 404 |
| `POST /api/ai-chat` | user | Chat AI meal planner | 200, 401, 500 |
| `POST /api/webhook/borderpay` | token webhook | Webhook pembayaran BorderPay | 200, 400, 401, 404, 500 |
| `POST /api/setup-admin` | header `x-setup-secret` | Buat admin pertama; mati bila `SETUP_ADMIN_SECRET` tidak diset | 201, 400, 404, 409 |

## Health check dan CORS

`GET /api/health` (publik) membalas 200 `{ "status": "ok", "database": "ok", "version": "<commit>" }`, atau 503 bila database tidak terjangkau.

API hanya mengirim header CORS untuk origin yang terdaftar di `ALLOWED_ORIGINS`.
