import test from "node:test";
import assert from "node:assert/strict";
import { resolveAccess } from "../src/lib/access-policy.ts";

const access = (pathname, role, method = "GET") => {
  const d = resolveAccess({ pathname, method, isLoggedIn: role !== undefined, role });
  return d.type === "redirect" ? d.to : d.type === "deny" ? d.status : "allow";
};

test("halaman publik terbuka untuk tamu", () => {
  for (const p of ["/", "/about", "/help", "/onboarding", "/logout", "/login", "/vendor/register"]) {
    assert.equal(access(p), "allow", p);
  }
});

test("tamu dialihkan ke halaman login yang sesuai", () => {
  assert.equal(access("/admin/users"), "/admin/login");
  assert.equal(access("/vendor/menu"), "/vendor/login");
  for (const p of ["/dashboard", "/vendors/abc", "/menus/1", "/orders/1", "/premium", "/ai-chat"]) {
    assert.equal(access(p), "/login", p);
  }
});

test("tiap role hanya masuk ke portalnya", () => {
  assert.equal(access("/admin/users", "user"), "/dashboard");
  assert.equal(access("/vendor/menu", "user"), "/dashboard");
  assert.equal(access("/admin/users", "vendor"), "/vendor/dashboard");
  assert.equal(access("/dashboard", "vendor"), "/vendor/dashboard");
  assert.equal(access("/dashboard", "admin"), "/admin/dashboard");
  assert.equal(access("/admin/users", "admin"), "allow");
  assert.equal(access("/vendor/menu", "vendor"), "allow");
  assert.equal(access("/vendors", "user"), "allow");
});

test("user yang sudah login tidak kembali ke halaman login", () => {
  assert.equal(access("/login", "user"), "/dashboard");
  assert.equal(access("/vendor/login", "vendor"), "/vendor/dashboard");
});

test("API: 401 untuk tamu, 403 untuk role yang salah", () => {
  assert.equal(access("/api/upload", undefined, "POST"), 401);
  assert.equal(access("/api/upload", "user", "POST"), 403);
  assert.equal(access("/api/upload", "vendor", "POST"), "allow");
  assert.equal(access("/api/menus/1", "user", "DELETE"), 403);
  assert.equal(access("/api/menus/1", undefined, "GET"), "allow");
  assert.equal(access("/api/vendor/profile", "user"), 403);
  assert.equal(access("/api/orders/1/track"), 401);
});

test("API publik dan webhook tidak terblokir", () => {
  assert.equal(access("/api/menus"), "allow");
  assert.equal(access("/api/reviews/abc"), "allow");
  assert.equal(access("/api/webhook/borderpay", undefined, "POST"), "allow");
});
