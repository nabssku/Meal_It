import "server-only";
import { promises as fs } from "node:fs";
import path from "node:path";
import { v2 as cloudinary } from "cloudinary";
import { prisma } from "@/lib/prisma";
import { buildStorageKey, LOCAL_FILE_PREFIX, parseManagedUrl, parseStorageKey } from "@/lib/storage-key";
import type { ImageType, UploadCategory } from "@/lib/validations/upload";

/**
 * Penyimpanan file.
 * - Cloudinary bila CLOUDINARY_* terisi.
 * - Folder storage/uploads (di luar public/) untuk development tanpa Cloudinary.
 */

const LOCAL_ROOT = path.join(process.cwd(), "storage", "uploads");

export class StorageUnavailableError extends Error {}

function getDriver(): "cloudinary" | "local" {
  const { CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET } = process.env;
  if (CLOUDINARY_CLOUD_NAME && CLOUDINARY_API_KEY && CLOUDINARY_API_SECRET) {
    cloudinary.config({
      cloud_name: CLOUDINARY_CLOUD_NAME,
      api_key: CLOUDINARY_API_KEY,
      api_secret: CLOUDINARY_API_SECRET,
      secure: true,
    });
    return "cloudinary";
  }
  // Filesystem Vercel read-only dan tidak persisten, jadi jangan dipakai di produksi.
  if (process.env.NODE_ENV === "production") {
    throw new StorageUnavailableError("Konfigurasi penyimpanan file belum lengkap.");
  }
  return "local";
}

const publicIdOf = (key: string) => key.replace(/\.[a-z]+$/, "");

export async function saveImage(
  bytes: Buffer,
  options: { ownerId: string; category: UploadCategory; type: ImageType }
): Promise<string> {
  const key = buildStorageKey(options.ownerId, options.category, options.type.ext);

  if (getDriver() === "local") {
    const target = path.join(LOCAL_ROOT, key);
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(target, bytes, { flag: "wx" });
    return `${LOCAL_FILE_PREFIX}${key}`;
  }

  return new Promise((resolve, reject) => {
    cloudinary.uploader
      .upload_stream(
        {
          public_id: publicIdOf(key),
          resource_type: "image",
          format: options.type.ext,
          allowed_formats: ["jpg", "png", "webp"],
          overwrite: false,
          // Gambar di-encode ulang: ukuran dibatasi dan metadata EXIF/GPS terbuang.
          transformation: [{ width: 1600, height: 1600, crop: "limit", quality: "auto" }],
        },
        (error, result) => {
          if (error || !result) reject(error ?? new Error("Cloudinary tidak mengembalikan hasil."));
          else resolve(result.secure_url);
        }
      )
      .end(bytes);
  });
}

/** Membaca file lokal untuk /api/files. Key di luar pola selalu ditolak. */
export async function readLocalImage(rawKey: string): Promise<Buffer | null> {
  const parsed = parseStorageKey(rawKey);
  if (!parsed) return null;
  try {
    return await fs.readFile(path.join(LOCAL_ROOT, parsed.key));
  } catch {
    return null;
  }
}

export function parseStoredUrl(url: string) {
  return parseManagedUrl(url, process.env.CLOUDINARY_CLOUD_NAME);
}

export async function isImageInUse(url: string): Promise<boolean> {
  const [menus, vendors, ads] = await Promise.all([
    prisma.menu.count({ where: { image: url } }),
    prisma.vendor.count({ where: { OR: [{ logo: url }, { banner: url }] } }),
    prisma.advertisement.count({ where: { imageUrl: url } }),
  ]);
  return menus + vendors + ads > 0;
}

export async function deleteImage(url: string): Promise<void> {
  const parsed = parseStoredUrl(url);
  if (!parsed) throw new Error("File tidak dikelola oleh aplikasi ini.");

  if (url.startsWith(LOCAL_FILE_PREFIX)) {
    await fs.rm(path.join(LOCAL_ROOT, parsed.key), { force: true });
    return;
  }
  getDriver();
  const result = await cloudinary.uploader.destroy(publicIdOf(parsed.key), {
    resource_type: "image",
    invalidate: true,
  });
  if (result.result !== "ok" && result.result !== "not found") {
    throw new Error(`Cloudinary gagal menghapus file: ${result.result}`);
  }
}

/**
 * Menghapus gambar lama setelah record-nya diganti atau dihapus.
 * Hanya untuk file milik ownerIds yang tidak dipakai record lain. Kegagalan
 * dicatat saja, karena perubahan data utamanya sudah berhasil.
 */
export async function cleanupUnusedImages(
  urls: Array<string | null | undefined>,
  ownerIds: string[]
): Promise<void> {
  for (const url of new Set(urls)) {
    if (!url) continue;
    const parsed = parseStoredUrl(url);
    if (!parsed || !ownerIds.includes(parsed.ownerId)) continue;
    try {
      if (!(await isImageInUse(url))) await deleteImage(url);
    } catch (error) {
      console.error("[Storage] Gagal membersihkan file lama:", parsed.key, error);
    }
  }
}
