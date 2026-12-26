import { NextResponse } from "next/server";
import { jsonNotFound } from "@/lib/api";
import { readLocalImage } from "@/lib/storage";
import { detectImageType } from "@/lib/validations/upload";

/**
 * GET /api/files/<key>
 * Menyajikan file dari penyimpanan lokal (development). Di produksi gambar
 * diambil langsung dari CDN Cloudinary.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ key: string[] }> }) {
  const { key } = await params;
  const bytes = await readLocalImage(key.join("/"));
  const type = bytes && detectImageType(bytes);
  if (!bytes || !type) return jsonNotFound("File tidak ditemukan.");

  return new NextResponse(new Uint8Array(bytes), {
    headers: {
      "Content-Type": type.mime,
      "Content-Disposition": "inline",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  });
}
