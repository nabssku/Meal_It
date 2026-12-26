import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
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
  menuCreateSchema,
  menuQuerySchema,
} from "@/lib/validations/menu";

const vendorSummarySelect = {
  id: true,
  name: true,
  city: true,
  rating: true,
  isActive: true,
} as const;

/**
 * GET /api/menus
 * Daftar menu (publik). Mendukung filter:
 * - vendorId, category, search (nama/deskripsi), available=true|false, limit (1-100)
 */
export async function GET(req: NextRequest) {
  try {
    const query = Object.fromEntries(req.nextUrl.searchParams.entries());
    const parsed = menuQuerySchema.safeParse(query);

    if (!parsed.success) {
      return jsonValidationError(formatZodIssues(parsed.error));
    }

    const { vendorId, category, search, available, limit } = parsed.data;

    const menus = await prisma.menu.findMany({
      where: {
        ...(vendorId ? { vendorId } : {}),
        ...(category ? { category: { equals: category, mode: "insensitive" } } : {}),
        ...(available !== undefined ? { isAvailable: available === "true" } : {}),
        ...(search
          ? {
              OR: [
                { name: { contains: search, mode: "insensitive" } },
                { description: { contains: search, mode: "insensitive" } },
              ],
            }
          : {}),
      },
      include: { vendor: { select: vendorSummarySelect } },
      orderBy: { name: "asc" },
      take: limit ?? 50,
    });

    return NextResponse.json({ menus, total: menus.length });
  } catch (error) {
    return handleRouteError(error);
  }
}

/**
 * POST /api/menus
 * Menambah menu baru. Hanya user dengan role "vendor" atau "admin" yang boleh.
 * Vendor FREE dibatasi maksimal 5 menu.
 */
export async function POST(req: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return jsonUnauthorized();
    }

    const role = session.user.role;
    if (role !== "vendor" && role !== "admin") {
      return jsonForbidden("Hanya vendor atau admin yang dapat menambah menu.");
    }

    const body = await parseJsonBody(req);
    if (!body.ok) return body.response;

    const parsed = menuCreateSchema.safeParse(body.data);
    if (!parsed.success) {
      return jsonValidationError(formatZodIssues(parsed.error));
    }

    const { vendorId: requestedVendorId, ...menuData } = parsed.data;

    let vendorId: string;

    if (role === "admin") {
      if (!requestedVendorId) {
        return jsonValidationError([
          { field: "vendorId", message: "vendorId wajib diisi oleh admin." },
        ]);
      }
      const vendor = await prisma.vendor.findUnique({
        where: { id: requestedVendorId },
        select: { id: true },
      });
      if (!vendor) {
        return jsonNotFound("Vendor tidak ditemukan.");
      }
      vendorId = vendor.id;
    } else {
      const vendor = await prisma.vendor.findUnique({
        where: { userId: session.user.id },
        select: { id: true, plan: true },
      });
      if (!vendor) {
        return jsonNotFound("Profil vendor untuk akun ini tidak ditemukan.");
      }
      if (vendor.plan === "FREE") {
        const menuCount = await prisma.menu.count({
          where: { vendorId: vendor.id },
        });
        if (menuCount >= 5) {
          return jsonForbidden(
            "Batas menu paket FREE tercapai (maksimal 5 menu). Upgrade ke PREMIUM untuk menambah menu."
          );
        }
      }
      vendorId = vendor.id;
    }

    const menu = await prisma.menu.create({
      data: { ...menuData, vendorId },
      include: { vendor: { select: vendorSummarySelect } },
    });

    return NextResponse.json({ menu }, { status: 201 });
  } catch (error) {
    return handleRouteError(error);
  }
}
