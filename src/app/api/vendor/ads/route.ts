import { NextResponse } from "next/server";
import { handleRouteError } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { requireVendorAccess } from "@/lib/session-guard";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const vendorId = searchParams.get("vendorId");

    if (!vendorId) {
      return NextResponse.json({ error: "Missing vendorId query param" }, { status: 400 });
    }

    // Daftar ini memuat iklan nonaktif, jadi hanya untuk pemilik toko dan admin.
    await requireVendorAccess(vendorId);

    const ads = await prisma.advertisement.findMany({
      where: { vendorId },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json(ads);
  } catch (error) {
    return handleRouteError(error);
  }
}
