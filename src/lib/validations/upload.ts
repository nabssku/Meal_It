/**
 * Validasi file upload: ukuran, tipe, dan nama file.
 * Tanpa dependensi server, jadi aturan yang sama dipakai di browser dan server.
 */

/** 4 MB: di bawah batas body 4,5 MB milik Vercel Functions. */
export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;
export const MAX_FILENAME_LENGTH = 150;

export const UPLOAD_CATEGORIES = ["menu", "logo", "banner", "ad"] as const;
export type UploadCategory = (typeof UPLOAD_CATEGORIES)[number];

export type ImageType = { mime: string; ext: "jpg" | "png" | "webp" };

const ALLOWED_TYPES: Array<ImageType & { aliases: string[] }> = [
  { mime: "image/jpeg", ext: "jpg", aliases: ["jpg", "jpeg"] },
  { mime: "image/png", ext: "png", aliases: ["png"] },
  { mime: "image/webp", ext: "webp", aliases: ["webp"] },
];

export const UPLOAD_ACCEPT = ALLOWED_TYPES.map((t) => t.mime).join(",");

/** Ekstensi yang tidak boleh muncul di tengah nama, misalnya "foto.php.jpg". */
const DANGEROUS_EXTENSIONS =
  /\.(php\d?|phtml|phar|js|mjs|cjs|ts|html?|xhtml|svg|xml|exe|dll|bat|cmd|com|sh|ps1|jsp|aspx?|cgi|py|pl|jar|msi|vbs)(?=\.|$)/i;

export type UploadIssue = { status: 400 | 413 | 415; code: string; message: string };
type Result<T> = { ok: true; value: T } | { ok: false; issue: UploadIssue };

const fail = (status: UploadIssue["status"], code: string, message: string) =>
  ({ ok: false, issue: { status, code, message } }) as const;

export function isUploadCategory(value: unknown): value is UploadCategory {
  return UPLOAD_CATEGORIES.includes(value as UploadCategory);
}

export function validateFileName(name: string): Result<ImageType> {
  if (!name || !name.trim() || name.length > MAX_FILENAME_LENGTH) {
    return fail(400, "INVALID_FILENAME", `Nama file wajib ada dan maksimal ${MAX_FILENAME_LENGTH} karakter.`);
  }
  if (/[\u0000-\u001f\u007f<>:"/\\|?*]/.test(name) || name.includes("..") || name.startsWith(".")) {
    return fail(400, "INVALID_FILENAME", "Nama file mengandung karakter yang tidak diizinkan.");
  }
  if (DANGEROUS_EXTENSIONS.test(name)) {
    return fail(415, "UNSUPPORTED_FILE_TYPE", "Ekstensi file tidak diizinkan. Gunakan JPG, PNG, atau WebP.");
  }
  const ext = name.includes(".") ? name.split(".").pop()!.toLowerCase() : "";
  const type = ALLOWED_TYPES.find((t) => t.aliases.includes(ext));
  if (!type) {
    return fail(415, "UNSUPPORTED_FILE_TYPE", "Ekstensi file harus JPG, PNG, atau WebP.");
  }
  return { ok: true, value: { mime: type.mime, ext: type.ext } };
}

export function validateFileSize(size: number): Result<number> {
  if (size <= 0) return fail(400, "EMPTY_FILE", "File kosong.");
  if (size > MAX_UPLOAD_BYTES) {
    return fail(413, "FILE_TOO_LARGE", `Ukuran file maksimal ${MAX_UPLOAD_BYTES / 1024 / 1024} MB.`);
  }
  return { ok: true, value: size };
}

/** Pemeriksaan yang bisa dilakukan tanpa membaca isi file. */
export function validateFileMeta(file: { name: string; size: number; type: string }): Result<ImageType> {
  const size = validateFileSize(file.size);
  if (!size.ok) return size;
  const name = validateFileName(file.name);
  if (!name.ok) return name;
  if (file.type !== name.value.mime) {
    return fail(415, "UNSUPPORTED_FILE_TYPE", "Tipe file tidak sesuai dengan ekstensinya.");
  }
  return name;
}

/** Mengenali gambar dari magic bytes, bukan dari klaim browser. */
export function detectImageType(bytes: Uint8Array): ImageType | null {
  const startsWith = (sig: number[], offset = 0) => sig.every((b, i) => bytes[offset + i] === b);

  if (startsWith([0xff, 0xd8, 0xff])) return { mime: "image/jpeg", ext: "jpg" };
  if (startsWith([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return { mime: "image/png", ext: "png" };
  if (startsWith([0x52, 0x49, 0x46, 0x46]) && startsWith([0x57, 0x45, 0x42, 0x50], 8)) {
    return { mime: "image/webp", ext: "webp" };
  }
  return null;
}

/** Validasi lengkap di server: metadata lalu isi file harus saling cocok. */
export function validateImage(
  file: { name: string; size: number; type: string },
  bytes: Uint8Array
): Result<ImageType> {
  const meta = validateFileMeta(file);
  if (!meta.ok) return meta;
  const actual = detectImageType(bytes);
  if (!actual || actual.mime !== meta.value.mime) {
    return fail(415, "UNSUPPORTED_FILE_TYPE", "Isi file bukan gambar JPG, PNG, atau WebP yang sesuai.");
  }
  return { ok: true, value: actual };
}
