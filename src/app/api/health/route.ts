import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

/** Dicek setelah deploy dan rollback: aplikasi hidup dan database terjangkau. */
export async function GET() {
  const version = process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? "local";
  try {
    await prisma.$queryRaw`SELECT 1`;
    return NextResponse.json({ status: "ok", database: "ok", version }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[Health] database tidak terjangkau:", (error as Error).message);
    return NextResponse.json(
      { status: "error", database: "error", version },
      { status: 503, headers: { "Cache-Control": "no-store" } }
    );
  }
}
