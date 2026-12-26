import test from "node:test";
import assert from "node:assert/strict";
import {
  formatZodIssues,
  menuCreateSchema,
  menuQuerySchema,
  menuUpdateSchema,
} from "../src/lib/validations/menu.ts";

const validMenu = {
  name: "Nasi Ayam Geprek",
  description: "Nasi, ayam geprek, sambal bawang",
  price: 18000,
  calories: 520,
  protein: 28,
  fat: 18,
  carbs: 60,
  image: "https://example.com/menu.jpg",
  tags: ["Pedas", "HighProtein"],
  isAvailable: true,
  stock: 20,
  category: "tinggi protein",
};

test("POST valid: payload benar dan default tags/isAvailable terisi", () => {
  const input = { ...validMenu };
  delete input.tags;
  delete input.isAvailable;

  const result = menuCreateSchema.safeParse(input);
  assert.equal(result.success, true);
  assert.deepEqual(result.data.tags, []);
  assert.equal(result.data.isAvailable, true);
  assert.equal(result.data.price, 18000);
});

test("POST valid: string angka dikonversi menjadi number", () => {
  const result = menuCreateSchema.safeParse({
    ...validMenu,
    price: "17500",
    calories: "400",
    protein: "25",
  });
  assert.equal(result.success, true);
  assert.equal(result.data.price, 17500);
  assert.equal(result.data.calories, 400);
  assert.equal(result.data.protein, 25);
});

test("POST invalid: nama kosong ditolak", () => {
  const result = menuCreateSchema.safeParse({ ...validMenu, name: "   " });
  assert.equal(result.success, false);
  assert.equal(result.error.issues[0].path.join("."), "name");
});

test("POST invalid: harga negatif ditolak", () => {
  const result = menuCreateSchema.safeParse({ ...validMenu, price: -1000 });
  assert.equal(result.success, false);
  assert.ok(result.error.issues.some((issue) => issue.path.join(".") === "price"));
});

test("POST invalid: field wajib hilang dan angka bukan number ditolak", () => {
  const result = menuCreateSchema.safeParse({
    name: "",
    price: -1,
    calories: "abc",
  });
  assert.equal(result.success, false);
  const fields = result.error.issues.map((issue) => issue.path.join("."));
  assert.ok(fields.includes("name"));
  assert.ok(fields.includes("price"));
  assert.ok(fields.includes("calories"));
  assert.ok(fields.includes("protein"));
});

test("POST invalid: tag kosong dan tag lebih dari 20 ditolak", () => {
  const emptyTag = menuCreateSchema.safeParse({ ...validMenu, tags: [""] });
  assert.equal(emptyTag.success, false);

  const tooMany = menuCreateSchema.safeParse({
    ...validMenu,
    tags: Array.from({ length: 21 }, (_, i) => `tag-${i}`),
  });
  assert.equal(tooMany.success, false);
});

test("PATCH valid: partial hanya mengubah field yang dikirim (tanpa default)", () => {
  const result = menuUpdateSchema.safeParse({ price: 20000 });
  assert.equal(result.success, true);
  assert.deepEqual(result.data, { price: 20000 });
  assert.equal("isAvailable" in result.data, false);
  assert.equal("tags" in result.data, false);
});

test("PATCH invalid: nilai negatif ditolak", () => {
  const result = menuUpdateSchema.safeParse({ stock: -5 });
  assert.equal(result.success, false);
  assert.equal(result.error.issues[0].path.join("."), "stock");
});

test("QUERY valid: tipe data dikonversi dengan benar", () => {
  const result = menuQuerySchema.safeParse({
    available: "true",
    limit: "10",
    search: "nasi",
    vendorId: "vendor-1",
  });
  assert.equal(result.success, true);
  assert.equal(result.data.limit, 10);
  assert.equal(result.data.available, "true");
});

test("QUERY invalid: available bukan true/false dan limit di luar 1-100 ditolak", () => {
  const badAvailable = menuQuerySchema.safeParse({ available: "maybe" });
  assert.equal(badAvailable.success, false);

  const badLimitHigh = menuQuerySchema.safeParse({ limit: "101" });
  assert.equal(badLimitHigh.success, false);

  const badLimitLow = menuQuerySchema.safeParse({ limit: "0" });
  assert.equal(badLimitLow.success, false);
});

test("formatZodIssues menghasilkan field dan message yang ringkas", () => {
  const result = menuCreateSchema.safeParse({ name: "", price: -1 });
  assert.equal(result.success, false);
  const issues = formatZodIssues(result.error);
  assert.ok(Array.isArray(issues));
  assert.ok(issues.length > 0);
  assert.ok(issues.every((issue) => typeof issue.field === "string" && typeof issue.message === "string"));
  assert.ok(issues.some((issue) => issue.field === "name"));
});
