import "server-only";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

/**
 * Guard otorisasi untuk server action, route handler, dan halaman server.
 *
 * Server action adalah endpoint POST publik: siapa pun bisa memanggilnya tanpa
 * membuka halamannya. Jadi setiap action wajib memanggil guard ini sendiri.
 * Role selalu dibaca dari database, bukan dari JWT, supaya pencabutan role
 * langsung berlaku.
 */

export type Role = "user" | "vendor" | "admin";

export type Actor = { id: string; role: Role };

export class AuthorizationError extends Error {
  readonly status: 401 | 403;

  constructor(status: 401 | 403, message: string) {
    super(message);
    this.name = "AuthorizationError";
    this.status = status;
  }
}

async function getActor(): Promise<Actor | null> {
  const session = await auth();
  if (!session?.user?.id) return null;
  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { id: true, role: true },
  });
  return user ? { id: user.id, role: user.role as Role } : null;
}

export async function requireUser(): Promise<Actor> {
  const actor = await getActor();
  if (!actor) throw new AuthorizationError(401, "Kamu harus login terlebih dahulu.");
  return actor;
}

export async function requireRole(...roles: Role[]): Promise<Actor> {
  const actor = await requireUser();
  if (!roles.includes(actor.role)) {
    throw new AuthorizationError(403, "Kamu tidak memiliki akses untuk aksi ini.");
  }
  return actor;
}

/** Admin boleh mengelola semua toko; vendor hanya toko miliknya. */
export async function requireVendorAccess(vendorId: string) {
  const actor = await requireRole("vendor", "admin");
  const vendor = await prisma.vendor.findUnique({
    where: { id: String(vendorId) },
    select: { id: true, userId: true, name: true, plan: true, logo: true, banner: true },
  });
  // Pesan disamakan agar ID toko milik orang lain tidak bisa ditebak.
  if (!vendor || (actor.role !== "admin" && vendor.userId !== actor.id)) {
    throw new AuthorizationError(403, "Kamu hanya dapat mengelola toko milikmu sendiri.");
  }
  return { actor, vendor };
}

/**
 * Mengakhiri sesi yang lolos proxy tetapi sudah tidak sah di database
 * (akun dihapus atau role dicabut). Mengalihkan langsung ke halaman login akan
 * berputar terus karena cookie lama masih terbaca oleh proxy.
 */
export function redirectStaleSession(loginPath: string): never {
  redirect(`/logout?callbackUrl=${encodeURIComponent(loginPath)}`);
}

/** Guard untuk halaman di portal admin. */
export async function requireAdminPage(): Promise<Actor> {
  const actor = await getActor();
  if (actor?.role !== "admin") redirectStaleSession("/admin/login");
  return actor;
}
