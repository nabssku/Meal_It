import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { handleRouteError, jsonNotFound, jsonValidationError } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { formatZodIssues } from "@/lib/validations/menu";
import { registerUserSchema } from "@/lib/validations/auth";

function isValidSecret(given: string | null) {
  const expected = process.env.SETUP_ADMIN_SECRET;
  if (!expected || expected.length < 32 || !given) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * POST /api/setup-admin
 * Membuat admin pertama. Mati (404) kecuali SETUP_ADMIN_SECRET (min. 32 karakter)
 * diset dan dikirim lewat header x-setup-secret. Tidak bisa mengubah akun yang
 * sudah ada. Hapus env tersebut setelah dipakai.
 */
export async function POST(req: NextRequest) {
  if (!isValidSecret(req.headers.get("x-setup-secret"))) return jsonNotFound();

  try {
    const parsed = registerUserSchema.safeParse({
      email: process.env.ADMIN_EMAIL,
      password: process.env.ADMIN_PASSWORD,
      name: "Superadmin",
    });
    if (!parsed.success) return jsonValidationError(formatZodIssues(parsed.error));

    const { email, name, password } = parsed.data;
    await prisma.user.create({
      data: { email, name, password: await bcrypt.hash(password, 10), role: "admin" },
    });
    return NextResponse.json({ success: true }, { status: 201 });
  } catch (error) {
    return handleRouteError(error);
  }
}
