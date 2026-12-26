/**
 * Uji integrasi Tahap 5: login, role, upload, dan penghapusan file.
 *
 * Butuh server development (`npm run dev`) dan database LOKAL. Skrip membuat
 * akun uji lalu menghapusnya lagi, karena itu menolak berjalan di database lain.
 * Kosongkan CLOUDINARY_* agar file uji masuk ke storage/uploads.
 *
 *   npm run test:security
 */
import "dotenv/config";
import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import pg from "pg";

const BASE_URL = (process.env.BASE_URL || "http://localhost:3000").replace(/\/$/, "");
const dbUrl = new URL(process.env.DATABASE_URL);
if (!["localhost", "127.0.0.1"].includes(dbUrl.hostname)) {
  throw new Error(`Uji ini hanya untuk database lokal, bukan ${dbUrl.hostname}.`);
}

const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
const run = `t${randomBytes(5).toString("hex")}`;
const password = `Uji${randomBytes(8).toString("hex")}1`;
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64"
);
const accounts = {
  user: { id: `${run}user`, role: "user" },
  vendorA: { id: `${run}va`, role: "vendor" },
  vendorB: { id: `${run}vb`, role: "vendor" },
  admin: { id: `${run}adm`, role: "admin" },
};
const cookies = {};

class Jar {
  #items = new Map();
  store(res) {
    for (const line of res.headers.getSetCookie()) {
      const [pair, ...attrs] = line.split(";");
      const at = pair.indexOf("=");
      const expired = attrs.some((a) => /max-age=0|expires=thu, 01 jan 1970/i.test(a));
      if (expired) this.#items.delete(pair.slice(0, at));
      else this.#items.set(pair.slice(0, at), pair.slice(at + 1));
    }
  }
  toString() {
    return [...this.#items].map(([k, v]) => `${k}=${v}`).join("; ");
  }
}

async function login(email, pass) {
  const jar = new Jar();
  const csrf = await fetch(`${BASE_URL}/api/auth/csrf`);
  jar.store(csrf);
  const { csrfToken } = await csrf.json();
  const res = await fetch(`${BASE_URL}/api/auth/callback/credentials`, {
    method: "POST",
    redirect: "manual",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Cookie: String(jar) },
    body: new URLSearchParams({ csrfToken, email, password: pass }),
  });
  jar.store(res);
  return { jar, setCookie: res.headers.getSetCookie().find((c) => c.includes("session-token")) };
}

const request = (path, who, init = {}) =>
  fetch(`${BASE_URL}${path}`, {
    redirect: "manual",
    ...init,
    headers: { ...init.headers, ...(who ? { Cookie: String(cookies[who]) } : {}) },
  });

function upload(who, { bytes = PNG, name = "foto.png", type = "image/png", category = "menu" } = {}) {
  const body = new FormData();
  body.append("file", new File([bytes], name, { type }));
  body.append("category", category);
  return request("/api/upload", who, { method: "POST", body });
}

const sendJson = (path, who, method, data) =>
  request(path, who, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });

const removeFile = (who, url) => sendJson("/api/upload", who, "DELETE", { url });

before(async () => {
  await db.connect();
  const hash = await bcrypt.hash(password, 10);
  for (const { id, role } of Object.values(accounts)) {
    await db.query(
      `INSERT INTO "User" (id, email, name, password, role, "updatedAt") VALUES ($1, $2, $1, $3, $4, now())`,
      [id, `${id}@example.test`, hash, role]
    );
    if (role === "vendor") {
      await db.query(
        `INSERT INTO "Vendor" (id, "userId", name, "updatedAt") VALUES ($1, $1, $1, now())`,
        [id]
      );
    }
  }
  await Promise.all(
    Object.entries(accounts).map(async ([who, { id }]) => {
      cookies[who] = (await login(`${id}@example.test`, password)).jar;
    })
  );
});

after(async () => {
  const ids = Object.values(accounts).map((a) => a.id);
  await db.query(`DELETE FROM "Menu" WHERE "vendorId" = ANY($1)`, [ids]);
  await db.query(`DELETE FROM "Vendor" WHERE id = ANY($1)`, [ids]);
  await db.query(`DELETE FROM "User" WHERE id = ANY($1)`, [ids]);
  await db.end();
});

test("login: password salah tidak menghasilkan sesi", async () => {
  const { setCookie } = await login(`${accounts.user.id}@example.test`, "SalahTotal1");
  assert.equal(setCookie, undefined);
});

test("login: cookie sesi HttpOnly, SameSite, dan berisi role", async () => {
  const { setCookie } = await login(`${accounts.vendorA.id}@example.test`, password);
  assert.match(setCookie, /HttpOnly/i);
  assert.match(setCookie, /SameSite=Lax/i);
  const session = await (await request("/api/auth/session", "vendorA")).json();
  assert.equal(session.user.role, "vendor");
  assert.equal(session.user.id, accounts.vendorA.id);
});

test("logout: cookie sesi dihapus dan rute privat kembali terkunci", async () => {
  const { jar } = await login(`${accounts.user.id}@example.test`, password);
  const headers = () => ({ Cookie: String(jar) });
  const csrf = await fetch(`${BASE_URL}/api/auth/csrf`, { headers: headers() });
  jar.store(csrf);
  const { csrfToken } = await csrf.json();
  const res = await fetch(`${BASE_URL}/api/auth/signout`, {
    method: "POST",
    redirect: "manual",
    headers: { ...headers(), "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ csrfToken }),
  });
  jar.store(res);
  assert.doesNotMatch(String(jar), /session-token/);
  const status = await fetch(`${BASE_URL}/api/user/profile-status`, { headers: headers() });
  assert.equal(status.status, 401);
});

test("middleware: halaman dialihkan sesuai role", async () => {
  const target = async (path, who) =>
    new URL((await request(path, who)).headers.get("location"), BASE_URL).pathname;
  assert.equal(await target("/admin/dashboard"), "/admin/login");
  assert.equal(await target("/vendor/dashboard"), "/vendor/login");
  assert.equal(await target("/orders"), "/login");
  assert.equal(await target("/admin/dashboard", "user"), "/dashboard");
  assert.equal(await target("/admin/users", "vendorA"), "/vendor/dashboard");
});

test("role yang dicabut di database langsung berlaku", async () => {
  await db.query(`UPDATE "User" SET role = 'user' WHERE id = $1`, [accounts.vendorB.id]);
  try {
    assert.equal((await upload("vendorB")).status, 403);
  } finally {
    await db.query(`UPDATE "User" SET role = 'vendor' WHERE id = $1`, [accounts.vendorB.id]);
  }
});

test("upload: tamu 401, user biasa 403", async () => {
  assert.equal((await upload()).status, 401);
  assert.equal((await upload("user")).status, 403);
});

test("upload: tipe, nama, ukuran, dan isi palsu ditolak", async () => {
  const cases = [
    [{ name: "a.svg", type: "image/svg+xml", bytes: Buffer.from("<svg/>") }, 415],
    [{ name: "shell.php.png" }, 415],
    [{ bytes: Buffer.from("<script>alert(1)</script>") }, 415],
    [{ name: "a.jpg", type: "image/png" }, 415],
    [{ bytes: Buffer.alloc(0) }, 400],
    [{ bytes: Buffer.concat([PNG, Buffer.alloc(4 * 1024 * 1024)]) }, 413],
    [{ category: "../rahasia" }, 400],
  ];
  for (const [options, expected] of cases) {
    const res = await upload("vendorA", options);
    assert.equal(res.status, expected, `${options.name ?? options.category ?? "isi file"}`);
  }
});

test("file: nama diacak, bisa dibaca, traversal ditolak", async () => {
  const res = await upload("vendorA", { name: "rahasia dapur.png" });
  assert.equal(res.status, 201);
  const { url } = await res.json();
  assert.match(url, new RegExp(`/mealit/${accounts.vendorA.id}/menu/[0-9a-f-]{36}\\.png$`));

  const file = await request(url);
  assert.equal(file.status, 200);
  assert.equal(file.headers.get("content-type"), "image/png");
  assert.equal(file.headers.get("x-content-type-options"), "nosniff");
  assert.equal((await request("/api/files/..%2f..%2f.env")).status, 404);

  assert.equal((await removeFile("vendorA", url)).status, 204);
  assert.equal((await request(url)).status, 404);
});

test("hapus: file orang lain 403, file eksternal 400, admin boleh", async () => {
  const { url } = await (await upload("vendorA")).json();
  assert.equal((await removeFile(undefined, url)).status, 401);
  assert.equal((await removeFile("vendorB", url)).status, 403);
  assert.equal((await removeFile("vendorA", "https://example.com/a.png")).status, 400);
  assert.equal((await removeFile("admin", url)).status, 204);
});

test("menu: kepemilikan dicek dan gambar lama ikut dibersihkan", async () => {
  const first = (await (await upload("vendorA")).json()).url;
  const second = (await (await upload("vendorA")).json()).url;
  const created = await sendJson("/api/menus", "vendorA", "POST", {
    name: "Menu Uji", price: 1000, calories: 1, protein: 1, image: first,
  });
  assert.equal(created.status, 201);
  const path = `/api/menus/${(await created.json()).menu.id}`;

  assert.equal((await removeFile("vendorA", first)).status, 409, "file yang dipakai tidak boleh dihapus");
  assert.equal((await sendJson(path, "vendorB", "PATCH", { price: 1 })).status, 403);
  assert.equal((await request(path, "vendorB", { method: "DELETE" })).status, 403);
  assert.equal((await sendJson(path, "vendorA", "PATCH", { image: "javascript:alert(1)" })).status, 400);

  assert.equal((await sendJson(path, "vendorA", "PATCH", { image: second })).status, 200);
  assert.equal((await request(first)).status, 404, "gambar lama harus terhapus");
  assert.equal((await request(second)).status, 200);

  assert.equal((await request(path, "vendorA", { method: "DELETE" })).status, 204);
  assert.equal((await request(second)).status, 404, "gambar menu yang dihapus harus terhapus");
});

test("data vendor lain tidak bisa dibaca", async () => {
  const path = `/api/vendor/ads?vendorId=${accounts.vendorA.id}`;
  assert.equal((await request(path)).status, 401);
  assert.equal((await request(path, "vendorB")).status, 403);
  assert.equal((await request(path, "vendorA")).status, 200);
});

test("setup-admin tidak bisa dipakai tanpa secret", async () => {
  assert.equal((await request("/api/setup-admin")).status, 405);
  assert.equal((await request("/api/setup-admin", undefined, { method: "POST" })).status, 404);
});
