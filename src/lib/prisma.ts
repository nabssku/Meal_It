import "server-only";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

function getPrismaClient(): PrismaClient {
  if (globalForPrisma.prisma) return globalForPrisma.prisma;

  const connectionString = process.env.DATABASE_URL;

  if (!connectionString) {
    throw new Error(
      "[Prisma] DATABASE_URL is not set. Check your .env file and restart the dev server."
    );
  }

  // Use pg Pool adapter — supports full database transactions with Neon Postgres
  const pool = new Pool({ connectionString });
  const adapter = new PrismaPg(pool);

  const client = new PrismaClient({
    adapter,
    // Hash password tidak ikut terbaca kecuali diminta eksplisit lewat `select`.
    omit: { user: { password: true } },
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });

  // Disimpan juga di produksi: tanpa ini setiap akses `prisma.*` membuat Pool baru.
  globalForPrisma.prisma = client as unknown as PrismaClient;

  return globalForPrisma.prisma;
}

export const prisma: PrismaClient = new Proxy({} as PrismaClient, {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  get(_, prop) { return (getPrismaClient() as any)[prop]; },
});
