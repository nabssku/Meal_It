/**
 * CORS untuk /api. Frontend dan API berada di domain yang sama, jadi secara
 * default tidak ada origin luar yang diizinkan. Tambahkan lewat ALLOWED_ORIGINS
 * (dipisah koma) bila ada klien di domain lain.
 */
export function parseAllowedOrigins(value?: string) {
  return (value ?? "")
    .split(",")
    .map((origin) => origin.trim().replace(/\/$/, ""))
    .filter((origin) => /^https?:\/\/[^/*]+$/.test(origin));
}

export function corsHeaders(origin: string | null, allowed: string[]): Record<string, string> {
  if (!origin || !allowed.includes(origin)) return { Vary: "Origin" };
  return {
    Vary: "Origin",
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Access-Control-Max-Age": "600",
  };
}
