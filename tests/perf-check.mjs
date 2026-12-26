/**
 * Ukur waktu respons endpoint publik. Hanya GET.
 *   BASE_URL=https://domain-kamu npm run test:perf
 */
const BASE_URL = (process.env.BASE_URL || "http://localhost:3000").replace(/\/$/, "");
const REQUESTS = 100;
const CONCURRENCY = 10;
const LIMIT_P95_MS = Number(process.env.LIMIT_P95_MS || 1000);
const PATHS = ["/", "/login", "/api/health", "/api/menus?limit=20"];

let failed = false;
for (const path of PATHS) {
  await fetch(BASE_URL + path).then((r) => r.arrayBuffer()); // pemanasan
  const times = [];
  let errors = 0;
  let next = 0;
  await Promise.all(
    Array.from({ length: CONCURRENCY }, async () => {
      while (next++ < REQUESTS) {
        const start = performance.now();
        const res = await fetch(BASE_URL + path);
        await res.arrayBuffer();
        times.push(performance.now() - start);
        if (!res.ok) errors++;
      }
    })
  );
  times.sort((a, b) => a - b);
  const at = (q) => Math.round(times[Math.ceil(times.length * q) - 1]);
  const ok = errors === 0 && at(0.95) <= LIMIT_P95_MS;
  failed ||= !ok;
  console.log(`${ok ? "LULUS" : "GAGAL"} ${path}  median ${at(0.5)} ms  p95 ${at(0.95)} ms  error ${errors}/${times.length}`);
}
process.exit(failed ? 1 : 0);
