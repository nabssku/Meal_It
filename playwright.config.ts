import "dotenv/config";
import { defineConfig } from "@playwright/test";

/** Server harus sudah berjalan. PW_CHANNEL=msedge memakai browser yang terpasang. */
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 60_000,
  expect: { timeout: 15_000 },
  workers: 1,
  reporter: [["list"]],
  use: {
    baseURL: process.env.BASE_URL || "http://localhost:3000",
    channel: process.env.PW_CHANNEL,
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
});
