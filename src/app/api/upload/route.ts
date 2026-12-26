import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  handleRouteError,
  jsonError,
  jsonForbidden,
  jsonValidationError,
  parseJsonBody,
} from "@/lib/api";
import { requireRole } from "@/lib/session-guard";
import { deleteImage, isImageInUse, parseStoredUrl, saveImage, StorageUnavailableError } from "@/lib/storage";
import { formatZodIssues } from "@/lib/validations/menu";
import { isUploadCategory, MAX_UPLOAD_BYTES, validateImage } from "@/lib/validations/upload";

/** Ruang untuk boundary dan field lain di multipart body. */
const MULTIPART_OVERHEAD = 64 * 1024;

const deleteSchema = z.object({ url: z.string().min(1, "url wajib diisi.").max(500) });

/**
 * POST /api/upload (multipart: file, category?)
 * Hanya vendor/admin. File disimpan di folder milik user yang login.
 */
export async function POST(req: NextRequest) {
  try {
    const actor = await requireRole("vendor", "admin");

    // Tolak body besar sebelum dibaca ke memori.
    if (Number(req.headers.get("content-length") ?? 0) > MAX_UPLOAD_BYTES + MULTIPART_OVERHEAD) {
      return jsonError(413, "Ukuran file maksimal 4 MB.", { code: "FILE_TOO_LARGE" });
    }

    const form = await req.formData().catch(() => null);
    const file = form?.get("file");
    if (!(file instanceof File)) {
      return jsonValidationError([{ field: "file", message: "File wajib diunggah." }]);
    }
    const category = form?.get("category") ?? "menu";
    if (!isUploadCategory(category)) {
      return jsonValidationError([{ field: "category", message: "Kategori upload tidak dikenal." }]);
    }

    const bytes = Buffer.from(await file.arrayBuffer());
    const check = validateImage(file, bytes);
    if (!check.ok) {
      return jsonError(check.issue.status, check.issue.message, { code: check.issue.code });
    }

    const url = await saveImage(bytes, { ownerId: actor.id, category, type: check.value });
    return NextResponse.json({ url }, { status: 201 });
  } catch (error) {
    if (error instanceof StorageUnavailableError) {
      return jsonError(503, error.message, { code: "STORAGE_UNAVAILABLE" });
    }
    return handleRouteError(error);
  }
}

/**
 * DELETE /api/upload (JSON: { url })
 * Hanya pemilik file atau admin. File yang masih dipakai data tidak dihapus.
 */
export async function DELETE(req: NextRequest) {
  try {
    const actor = await requireRole("vendor", "admin");

    const body = await parseJsonBody(req);
    if (!body.ok) return body.response;
    const parsed = deleteSchema.safeParse(body.data);
    if (!parsed.success) return jsonValidationError(formatZodIssues(parsed.error));

    const stored = parseStoredUrl(parsed.data.url);
    if (!stored) {
      return jsonValidationError([{ field: "url", message: "File tidak dikelola oleh aplikasi ini." }]);
    }
    if (actor.role !== "admin" && stored.ownerId !== actor.id) {
      return jsonForbidden("Kamu hanya dapat menghapus file milikmu sendiri.");
    }
    if (await isImageInUse(parsed.data.url)) {
      return jsonError(409, "File masih dipakai dan tidak dapat dihapus.", { code: "FILE_IN_USE" });
    }

    await deleteImage(parsed.data.url);
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    return handleRouteError(error);
  }
}
