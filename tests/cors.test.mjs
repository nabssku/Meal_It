import test from "node:test";
import assert from "node:assert/strict";
import { corsHeaders, parseAllowedOrigins } from "../src/lib/cors.ts";

test("CORS: tanpa ALLOWED_ORIGINS semua origin luar ditolak", () => {
  const headers = corsHeaders("https://jahat.example", parseAllowedOrigins(undefined));
  assert.equal(headers["Access-Control-Allow-Origin"], undefined);
});

test("CORS: hanya origin terdaftar yang diizinkan", () => {
  const allowed = parseAllowedOrigins("https://a.example/, https://b.example");
  assert.equal(corsHeaders("https://a.example", allowed)["Access-Control-Allow-Origin"], "https://a.example");
  assert.equal(corsHeaders("https://a.example.jahat.id", allowed)["Access-Control-Allow-Origin"], undefined);
});

test("CORS: wildcard dan nilai bukan origin diabaikan", () => {
  assert.deepEqual(parseAllowedOrigins("*, https://*.example, a.example, https://a.example/path"), []);
});
