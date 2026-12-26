/**
 * Uji end-to-end lewat browser: UI -> server action / API -> PostgreSQL -> UI.
 * Hanya berjalan di database lokal; semua data uji dihapus di akhir.
 */
import { randomBytes } from "node:crypto";
import { expect, test, type Browser, type Page } from "@playwright/test";
import pg from "pg";

const dbUrl = new URL(process.env.DATABASE_URL!);
if (!["localhost", "127.0.0.1"].includes(dbUrl.hostname)) {
  throw new Error(`Uji ini hanya untuk database lokal, bukan ${dbUrl.hostname}.`);
}

const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
const run = `e2e${randomBytes(4).toString("hex")}`;
const password = `Uji${randomBytes(8).toString("hex")}1`;
const vendorEmail = `${run}-vendor@example.test`;
const userEmail = `${run}-user@example.test`;
const menuName = `Menu ${run}`;

let vendor: Page;
let user: Page;

const newPage = async (browser: Browser) => (await browser.newContext()).newPage();

test.describe.configure({ mode: "serial" });

test.beforeAll(async ({ browser }) => {
  await db.connect();
  vendor = await newPage(browser);
  user = await newPage(browser);
});

test.afterAll(async () => {
  const { rows } = await db.query(`SELECT id FROM "User" WHERE email LIKE 'e2e%@example.test'`);
  const ids = rows.map((row) => row.id);
  const orders = `SELECT id FROM "Order" WHERE "userId" = ANY($1)`;
  await db.query(`DELETE FROM "OrderItem" WHERE "orderId" IN (${orders})`, [ids]);
  await db.query(`DELETE FROM "Order" WHERE "userId" = ANY($1)`, [ids]);
  await db.query(`DELETE FROM "Menu" WHERE "vendorId" IN (SELECT id FROM "Vendor" WHERE "userId" = ANY($1))`, [ids]);
  await db.query(`DELETE FROM "Vendor" WHERE "userId" = ANY($1)`, [ids]);
  await db.query(`DELETE FROM "User" WHERE id = ANY($1)`, [ids]);
  await db.end();
});

async function orderMenu() {
  const { rows } = await db.query(`SELECT id FROM "Menu" WHERE name = $1`, [menuName]);
  await user.goto(`/menus/${rows[0].id}`);
  await expect(user.getByText(menuName).first()).toBeVisible();
  await user.getByRole("button", { name: "Pesan Sekarang" }).click();
  await user.getByPlaceholder(/Tanpa sambal/).fill("Tanpa sambal");
  await user.getByRole("button", { name: "Pesan Sekarang" }).last().click();
  await expect(user.getByText(/Pesanan Berhasil/)).toBeVisible();
  await user.getByRole("link", { name: /Lacak Pesanan/ }).click();
  await expect(user).toHaveURL(/\/orders\/.+/);
}

const latestOrder = async () =>
  (
    await db.query(
      `SELECT o.status, o."totalAmount", o.notes, o."rejectionReason" FROM "Order" o
       JOIN "User" u ON u.id = o."userId" WHERE u.email = $1 ORDER BY o."createdAt" DESC LIMIT 1`,
      [userEmail]
    )
  ).rows[0];

test("vendor mendaftar dan masuk ke portal", async () => {
  await vendor.goto("/vendor/register");
  await vendor.locator('input[type="text"]').nth(0).fill("Pemilik Uji");
  await vendor.locator('input[type="text"]').nth(1).fill(`Dapur ${run}`);
  await vendor.locator('input[type="email"]').fill(vendorEmail);
  await vendor.locator('input[type="password"]').fill(password);
  await vendor.getByRole("button", { name: /Register as Vendor/ }).click();
  await expect(vendor).toHaveURL(/\/vendor\/dashboard/, { timeout: 20_000 });
});

test("vendor menambah menu dan menu tersimpan di database", async () => {
  await vendor.goto("/vendor/menu/new");
  await vendor.locator('[name="name"]').fill(menuName);
  await vendor.locator('textarea[name="description"]').fill("Menu untuk uji end-to-end");
  for (const [name, value] of [["price", "25000"], ["stock", "10"], ["calories", "400"], ["protein", "30"], ["carbs", "40"], ["fat", "10"]]) {
    await vendor.locator(`[name="${name}"]`).fill(value);
  }
  await vendor.getByRole("button", { name: "Save Dish" }).click();
  await expect(vendor).toHaveURL(/\/vendor\/menu$/);
  const { rows } = await db.query(`SELECT price, calories FROM "Menu" WHERE name = $1`, [menuName]);
  expect(rows).toEqual([{ price: 25000, calories: 400 }]);
});

test("user mendaftar, session aktif, dan portal vendor tertutup", async () => {
  await user.goto("/login");
  await user.getByRole("button", { name: /Create an account/ }).click();
  await user.getByPlaceholder("Alex Chen").fill("User Uji");
  await user.getByPlaceholder("name@example.com").fill(userEmail);
  await user.getByPlaceholder("••••••••").fill(password);
  await user.getByRole("button", { name: /Create Account/ }).click();
  await expect(user).toHaveURL(/\/profile-setup/, { timeout: 20_000 });
  await user.goto("/vendor/orders");
  await expect(user).not.toHaveURL(/\/vendor/);
});

test("pesanan berjalan dari user, diproses vendor, sampai selesai", async () => {
  await orderMenu();
  expect(await latestOrder()).toMatchObject({ status: "PENDING", totalAmount: 25000, notes: "Tanpa sambal" });

  await expect(user.getByText("LIVE")).toBeVisible();
  vendor.on("dialog", (dialog) => dialog.accept());
  await vendor.goto("/vendor/orders");
  const steps = [
    { tab: "Masuk", button: "Terima", status: "PROCESSING" },
    { tab: "Diproses", button: "Siap", status: "READY" },
    { tab: "Diproses", button: "Diambil", status: "COMPLETED" },
  ];
  for (const { tab, button, status } of steps) {
    await vendor.getByRole("button", { name: tab, exact: true }).click();
    await vendor.getByRole("button", { name: button, exact: true }).click();
    await expect.poll(async () => (await latestOrder()).status).toBe(status);
  }

  // Halaman user memperbarui status sendiri; label LIVE hilang saat pesanan selesai.
  await expect(user.getByText("LIVE")).toBeHidden();
  await user.reload();
  await expect(user.getByText("Riwayat Status")).toBeVisible();
  await expect(user.getByText(/telah (selesai|diambil|diterima)|sudah diambil|diambil oleh/i).first()).toBeVisible();
});

test("vendor menolak pesanan dan user melihat statusnya", async () => {
  await orderMenu();
  await vendor.goto("/vendor/orders");
  await vendor.getByRole("button", { name: "Tolak", exact: true }).click();
  await vendor.locator("textarea").fill("Bahan habis hari ini");
  await vendor.getByRole("button", { name: "Konfirmasi Tolak" }).click();
  await expect.poll(async () => (await latestOrder()).status).toBe("REJECTED");
  await user.reload();
  await expect(user.getByText(/Bahan habis/).first()).toBeVisible();
});

test("logout menutup halaman privat", async () => {
  await user.goto("/logout");
  await user.getByRole("button", { name: /keluar|logout|sign out/i }).first().click();
  await expect(user).toHaveURL(/\/login/, { timeout: 20_000 });
  await user.goto("/orders");
  await expect(user).toHaveURL(/\/login/);
});
