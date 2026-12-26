/**
 * Smoke test API ke server Meal-It yang sedang berjalan.
 *
 * Pemakaian (PowerShell):
 *   $env:BASE_URL = "http://localhost:3000"
 *   $env:SESSION_COOKIE = "authjs.session-token=ISI_COOKIE"   # opsional, untuk test CRUD
 *   npm run test:api
 *
 * Tanpa SESSION_COOKIE, hanya test publik / validasi / auth yang dijalankan.
 */
import test from "node:test";
import assert from "node:assert/strict";

const BASE_URL = (process.env.BASE_URL || "http://localhost:3000").replace(/\/$/, "");
const COOKIE = process.env.SESSION_COOKIE || "";
const HAS_COOKIE = COOKIE.length > 0;

async function api(path, { method = "GET", body, useCookie = true } = {}) {
  const headers = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (useCookie && COOKIE) headers.Cookie = COOKIE;

  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const text = await res.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }
  return { status: res.status, data };
}

const validMenuPayload = () => ({
  name: `Smoke Test Menu ${Date.now()}`,
  description: "Menu untuk pengujian API otomatis",
  price: 15000,
  calories: 400,
  protein: 20,
  fat: 10,
  carbs: 50,
  tags: ["SmokeTest"],
  isAvailable: true,
  stock: 10,
  category: "testing",
});

test("GET /api/menus mengembalikan 200 dan daftar menu", async () => {
  const { status, data } = await api("/api/menus");
  assert.equal(status, 200);
  assert.ok(Array.isArray(data.menus));
  assert.equal(typeof data.total, "number");
});

test("GET /api/menus?limit=999 ditolak 400 VALIDATION_ERROR", async () => {
  const { status, data } = await api("/api/menus?limit=999");
  assert.equal(status, 400);
  assert.equal(data.code, "VALIDATION_ERROR");
  assert.ok(Array.isArray(data.details));
});

test("GET /api/menus?available=maybe ditolak 400", async () => {
  const { status, data } = await api("/api/menus?available=maybe");
  assert.equal(status, 400);
  assert.equal(data.code, "VALIDATION_ERROR");
});

test("GET /api/menus/does-not-exist mengembalikan 404", async () => {
  const { status, data } = await api("/api/menus/does-not-exist");
  assert.equal(status, 404);
  assert.equal(data.code, "NOT_FOUND");
});

test("POST /api/menus tanpa sesi ditolak 401", async () => {
  const { status, data } = await api("/api/menus", {
    method: "POST",
    body: validMenuPayload(),
    useCookie: false,
  });
  assert.equal(status, 401);
  assert.equal(data.code, "UNAUTHORIZED");
});

test("POST /api/webhook/borderpay tanpa token ditolak 401", async () => {
  const { status } = await api("/api/webhook/borderpay", {
    method: "POST",
    body: {},
    useCookie: false,
  });
  assert.equal(status, 401);
});

test("GET /api/reviews/tidak-ada mengembalikan 200 daftar kosong", async () => {
  const { status, data } = await api("/api/reviews/tidak-ada");
  assert.equal(status, 200);
  assert.ok(Array.isArray(data.reviews));
  assert.equal(data.avgRating, 0);
  assert.equal(data.totalReviews, 0);
});

test(
  "CRUD menu lengkap (POST 201 -> GET 200 -> PATCH 200 -> DELETE 204 -> GET 404)",
  { skip: HAS_COOKIE ? false : "SESSION_COOKIE belum diisi (butuh sesi vendor/admin)" },
  async () => {
    let menuId = "";

    try {
      const created = await api("/api/menus", {
        method: "POST",
        body: validMenuPayload(),
      });
      assert.equal(created.status, 201, JSON.stringify(created.data));
      menuId = created.data?.menu?.id;
      assert.ok(menuId, "respons POST harus berisi menu.id");

      const detail = await api(`/api/menus/${menuId}`);
      assert.equal(detail.status, 200);
      assert.equal(detail.data.menu.id, menuId);

      const updated = await api(`/api/menus/${menuId}`, {
        method: "PATCH",
        body: { price: 18000, isAvailable: false },
      });
      assert.equal(updated.status, 200);
      assert.equal(updated.data.menu.price, 18000);
      assert.equal(updated.data.menu.isAvailable, false);

      const invalidUpdate = await api(`/api/menus/${menuId}`, {
        method: "PATCH",
        body: { price: -1 },
      });
      assert.equal(invalidUpdate.status, 400);
      assert.equal(invalidUpdate.data.code, "VALIDATION_ERROR");

      const emptyUpdate = await api(`/api/menus/${menuId}`, {
        method: "PATCH",
        body: {},
      });
      assert.equal(emptyUpdate.status, 400);

      const invalidCreate = await api("/api/menus", {
        method: "POST",
        body: { name: "", price: -1000, calories: "abc" },
      });
      assert.equal(invalidCreate.status, 400);
      assert.equal(invalidCreate.data.code, "VALIDATION_ERROR");

      const removed = await api(`/api/menus/${menuId}`, { method: "DELETE" });
      assert.equal(removed.status, 204);
      menuId = "";

      const afterDelete = await api(`/api/menus/${created.data.menu.id}`);
      assert.equal(afterDelete.status, 404);
    } finally {
      if (menuId) {
        await api(`/api/menus/${menuId}`, { method: "DELETE" }).catch(() => {});
      }
    }
  }
);
