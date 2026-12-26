import test from "node:test";
import assert from "node:assert/strict";
import {
  detectImageType,
  MAX_UPLOAD_BYTES,
  validateFileName,
  validateFileSize,
  validateImage,
} from "../src/lib/validations/upload.ts";
import { buildStorageKey, parseManagedUrl, parseStorageKey } from "../src/lib/storage-key.ts";

const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const JPG = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);
const file = (name, type, size = 12) => ({ name, type, size });

test("ukuran: kosong dan di atas 4 MB ditolak, tepat 4 MB diterima", () => {
  assert.equal(validateFileSize(0).issue.code, "EMPTY_FILE");
  assert.equal(validateFileSize(MAX_UPLOAD_BYTES).ok, true);
  assert.equal(validateFileSize(MAX_UPLOAD_BYTES + 1).issue.status, 413);
});

test("nama: karakter path, traversal, dan nama kepanjangan ditolak", () => {
  for (const name of ["", "../a.png", "a/b.png", "a\\b.png", "a\u0000.png", ".png", `${"a".repeat(200)}.png`]) {
    assert.equal(validateFileName(name).issue?.code, "INVALID_FILENAME", JSON.stringify(name));
  }
});

test("nama: ekstensi terlarang dan ekstensi ganda berbahaya ditolak", () => {
  for (const name of ["a.svg", "a.gif", "a", "a.php", "foto.php.jpg", "foto.html.png"]) {
    assert.equal(validateFileName(name).issue?.code, "UNSUPPORTED_FILE_TYPE", name);
  }
});

test("nama: nama foto yang wajar diterima", () => {
  for (const name of ["nasi goreng (1).jpg", "Foto.Menu.PNG", "ayam-geprek.webp", "a.jpeg"]) {
    assert.equal(validateFileName(name).ok, true, name);
  }
});

test("tipe: isi, MIME, dan ekstensi harus cocok", () => {
  assert.equal(validateImage(file("a.png", "image/png"), PNG).ok, true);
  assert.equal(validateImage(file("a.jpg", "image/jpeg"), JPG).ok, true);
  assert.equal(validateImage(file("a.png", "image/jpeg"), PNG).ok, false);
  assert.equal(validateImage(file("a.png", "image/png"), JPG).ok, false);
  const html = new TextEncoder().encode("<script>alert(1)</script>");
  assert.equal(validateImage(file("a.png", "image/png", html.length), html).issue.status, 415);
  assert.equal(detectImageType(html), null);
});

test("key: nama acak, pemilik terbaca kembali, traversal ditolak", () => {
  const key = buildStorageKey("user1", "menu", "png");
  assert.notEqual(key, buildStorageKey("user1", "menu", "png"));
  assert.equal(parseStorageKey(key).ownerId, "user1");
  assert.equal(parseStorageKey(`${key}/../../.env`), null);
  assert.equal(parseStorageKey("../../.env"), null);
  assert.throws(() => buildStorageKey("../x", "menu", "png"));
});

test("URL: hanya file milik aplikasi ini yang dikenali", () => {
  const key = buildStorageKey("user1", "logo", "jpg");
  const cdn = (cloud) => `https://res.cloudinary.com/${cloud}/image/upload/v17/${key}`;
  assert.equal(parseManagedUrl(cdn("mealit"), "mealit").ownerId, "user1");
  assert.equal(parseManagedUrl(`/api/files/${key}`).ownerId, "user1");
  assert.equal(parseManagedUrl(cdn("orang-lain"), "mealit"), null);
  assert.equal(parseManagedUrl("https://images.unsplash.com/photo-1", "mealit"), null);
});
