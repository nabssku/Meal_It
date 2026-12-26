import type { UploadCategory } from "@/lib/validations/upload";

/**
 * Key file: mealit/<ownerId>/<kategori>/<uuid>.<ext>
 * Pemilik tertanam di key, sehingga hak hapus bisa dicek tanpa tabel tambahan.
 * Nama asli dari pengguna tidak pernah dipakai sebagai nama penyimpanan.
 */
const KEY_PATTERN =
  /^mealit\/([a-z0-9]+)\/(?:menu|logo|banner|ad)\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(?:jpg|png|webp)$/;

export const LOCAL_FILE_PREFIX = "/api/files/";

export function buildStorageKey(ownerId: string, category: UploadCategory, ext: string) {
  const key = `mealit/${ownerId}/${category}/${crypto.randomUUID()}.${ext}`;
  if (!KEY_PATTERN.test(key)) throw new Error("Key penyimpanan tidak valid.");
  return key;
}

export function parseStorageKey(key: string): { key: string; ownerId: string } | null {
  const match = KEY_PATTERN.exec(key);
  return match ? { key, ownerId: match[1] } : null;
}

/** Mengubah URL menjadi key, atau null bila bukan file yang dikelola aplikasi ini. */
export function parseManagedUrl(url: string, cloudName?: string) {
  if (url.startsWith(LOCAL_FILE_PREFIX)) {
    return parseStorageKey(url.slice(LOCAL_FILE_PREFIX.length));
  }
  if (!cloudName) return null;
  const base = `https://res.cloudinary.com/${cloudName}/image/upload/`;
  if (!url.startsWith(base)) return null;
  return parseStorageKey(url.slice(base.length).replace(/^v\d+\//, ""));
}
