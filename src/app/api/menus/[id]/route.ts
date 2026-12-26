import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { cleanupUnusedImages } from "@/lib/storage";
import {
  handleRouteError,
  jsonForbidden,
  jsonNotFound,
  jsonUnauthorized,
  jsonValidationError,
  parseJsonBody,
} from "@/lib/api";
import {
  formatZodIssues,
  menuUpdateSchema,
} from "@/lib/validations/menu";

const vendorSummarySelect = {
  id: true,
  name: true,
  city: true,
  rating: true,
  isActive: true,
} as const;

type RouteContext = {
  params: Promise<{ id: string }>;
};

/**
 * GET /api/menus/[id]
 * Detail satu menu (publik). 200 bila ada, 404 bila tidak ditemukan.
 */
export async function GET(_req: NextRequest, { params }: RouteContext) {
  try {
    const { id } = await params;
    if (!id.trim()) {
      return jsonValidationError([{ field: "id", message: "ID menu wajib diisi." }]);
    }

    const menu = await prisma.menu.findUnique({
      where: { id },
      include: { vendor: { select: vendorSummarySelect } },
    });

    if (!menu) {
      return jsonNotFound("Menu tidak ditemukan.");
    }

    return NextResponse.json({ menu });
  } catch (error) {
    return handleRouteError(error);
  }
}

/**
 * PATCH /api/menus/[id]
 * Mengubah sebagian data menu. Hanya vendor pemilik menu atau admin.
 */
export async function PATCH(req: NextRequest, { params }: RouteContext) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return jsonUnauthorized();
    }

    const role = session.user.role;
    if (role !== "vendor" && role !== "admin") {
      return jsonForbidden("Hanya vendor atau admin yang dapat mengubah menu.");
    }

    const { id } = await params;
    const body = await parseJsonBody(req);
    if (!body.ok) return body.response;

    const parsed = menuUpdateSchema.safeParse(body.data);
    if (!parsed.success) {
      return jsonValidationError(formatZodIssues(parsed.error));
    }
    if (Object.keys(parsed.data).length === 0) {
      return jsonValidationError([
        { field: "(root)", message: "Minimal satu field harus diisi untuk diubah." },
      ]);
    }

    const existing = await prisma.menu.findUnique({
      where: { id },
      select: { id: true, image: true, vendor: { select: { userId: true } } },
    });

    if (!existing) {
      return jsonNotFound("Menu tidak ditemukan.");
    }
    if (role !== "admin" && existing.vendor.userId !== session.user.id) {
      return jsonForbidden("Kamu hanya dapat mengubah menu milik vendor sendiri.");
    }

    const menu = await prisma.menu.update({
      where: { id },
      data: parsed.data,
      include: { vendor: { select: vendorSummarySelect } },
    });
    await cleanupUnusedImages([existing.image], [existing.vendor.userId, session.user.id]);

    return NextResponse.json({ menu });
  } catch (error) {
    return handleRouteError(error);
  }
}

/**
 * DELETE /api/menus/[id]
 * Menghapus menu. Hanya vendor pemilik menu atau admin.
 * Mengembalikan 204 No Content; 409 bila menu masih direferensikan order/meal plan.
 */
export async function DELETE(_req: NextRequest, { params }: RouteContext) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return jsonUnauthorized();
    }

    const role = session.user.role;
    if (role !== "vendor" && role !== "admin") {
      return jsonForbidden("Hanya vendor atau admin yang dapat menghapus menu.");
    }

    const { id } = await params;

    const existing = await prisma.menu.findUnique({
      where: { id },
      select: { id: true, image: true, vendor: { select: { userId: true } } },
    });

    if (!existing) {
      return jsonNotFound("Menu tidak ditemukan.");
    }
    if (role !== "admin" && existing.vendor.userId !== session.user.id) {
      return jsonForbidden("Kamu hanya dapat menghapus menu milik vendor sendiri.");
    }

    await prisma.menu.delete({ where: { id } });
    await cleanupUnusedImages([existing.image], [existing.vendor.userId, session.user.id]);

    return new NextResponse(null, { status: 204 });
  } catch (error) {
    return handleRouteError(error);
  }
}
