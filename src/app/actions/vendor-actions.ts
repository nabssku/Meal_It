"use server";

import { prisma } from "@/lib/prisma";
import bcrypt from "bcryptjs";
import type { z } from "zod";
import { broadcastPush } from "@/lib/push";
import { checkAndUpdateMealPlanStatus } from "@/lib/meal-plan-status";
import { requireRole, requireUser, requireVendorAccess } from "@/lib/session-guard";
import { cleanupUnusedImages } from "@/lib/storage";
import { registerVendorSchema } from "@/lib/validations/auth";
import { menuCreateSchema, menuUpdateSchema } from "@/lib/validations/menu";
import {
  advertisementSchema,
  advertisementUpdateSchema,
  vendorProfileSchema,
} from "@/lib/validations/vendor";

/**
 * Argumen server action berasal dari browser, jadi tipe TypeScript-nya tidak
 * menjamin apa pun saat runtime. Field di luar skema dibuang.
 */
function parseInput<T extends z.ZodType>(schema: T, data: unknown): z.output<T> {
  const parsed = schema.safeParse(data);
  if (!parsed.success) throw new Error(parsed.error.issues[0].message);
  return parsed.data;
}

export async function registerVendor(data: {
  email: string;
  name: string;
  vendorName: string;
  password?: string;
}) {
  const { email, name, password, vendorName } = parseInput(registerVendorSchema, data);

  const existingUser = await prisma.user.findFirst({
    where: { email: { equals: email, mode: "insensitive" } },
    select: { id: true },
  });

  if (existingUser) {
    throw new Error("Account with this email already exists");
  }

  const hashedPassword = await bcrypt.hash(password, 10);

  // Sequential creates with manual cleanup (PrismaNeonHttp doesn't support interactive transactions)
  const user = await prisma.user.create({
    data: {
      email,
      name,
      password: hashedPassword,
      role: "vendor",
      allergies: [],
      preferences: [],
    },
  });

  let vendor;
  try {
    vendor = await prisma.vendor.create({
      data: {
        userId: user.id,
        name: vendorName,
      },
    });
  } catch (vendorError) {
    // Rollback: delete the created user on vendor creation failure
    await prisma.user.delete({ where: { id: user.id } }).catch(() => { });
    throw vendorError;
  }

  return { vendorId: vendor.id };
}

export async function updateVendorProfile(data: {
  vendorId: string;
  name?: string;
  description?: string;
  logo?: string;
  banner?: string;
  address?: string;
  city?: string;
  openingHours?: string;
  contact?: string;
  category?: string;
  isActive?: boolean;
  latitude?: number;
  longitude?: number;
  pakasirSlug?: string;
  pakasirApiKey?: string;
  deliveryFee?: number;
  isDeliveryEnabled?: boolean;
  deliveryRadius?: number;
}) {
  const { actor, vendor } = await requireVendorAccess(data.vendorId);
  const updated = await prisma.vendor.update({
    where: { id: vendor.id },
    data: parseInput(vendorProfileSchema, data),
  });
  await cleanupUnusedImages([vendor.logo, vendor.banner], [vendor.userId, actor.id]);
  return updated;
}

export async function addMenuItem(data: {
  vendorId: string;
  name: string;
  description?: string;
  price: number;
  calories: number;
  protein: number;
  fat?: number;
  carbs?: number;
  image?: string;
  category?: string;
  stock?: number;
  tags?: string[];
}) {
  const { vendor } = await requireVendorAccess(data.vendorId);
  const menuData = parseInput(menuCreateSchema, data);

  if (vendor.plan === "FREE") {
    const menuCount = await prisma.menu.count({
      where: { vendorId: vendor.id },
    });
    if (menuCount >= 5) {
      throw new Error(
        "Batas Menu Tercapai: Paket FREE hanya mengizinkan maksimal 5 menu. Silakan upgrade ke paket PREMIUM untuk menambahkan menu tanpa batas!"
      );
    }
  }

  const newMenu = await prisma.menu.create({
    data: { ...menuData, vendorId: vendor.id },
  });

  // Broadcast push notification
  await broadcastPush({
    title: "Menu Baru Tersedia! 🍽️",
    body: `${vendor.name} baru saja menambahkan menu baru: ${newMenu.name}. Cek sekarang!`,
    url: `/vendors`,
  }).catch((err) => console.error("Broadcast menu add notification failed:", err));

  return newMenu;
}

async function requireMenuAccess(menuId: string) {
  const menu = await prisma.menu.findUnique({
    where: { id: String(menuId) },
    select: { id: true, vendorId: true, image: true },
  });
  if (!menu) throw new Error("Menu tidak ditemukan.");
  return { menu, ...(await requireVendorAccess(menu.vendorId)) };
}

async function requireAdvertisementAccess(adId: string) {
  const ad = await prisma.advertisement.findUnique({
    where: { id: String(adId) },
    select: { id: true, vendorId: true, imageUrl: true },
  });
  if (!ad) throw new Error("Iklan tidak ditemukan.");
  return { ad, ...(await requireVendorAccess(ad.vendorId)) };
}

export async function updateMenuItem(id: string, data: Partial<{
  name: string;
  description: string;
  price: number;
  calories: number;
  protein: number;
  fat: number;
  carbs: number;
  image: string;
  category: string;
  stock: number;
  isAvailable: boolean;
  tags: string[];
}>) {
  const { menu, actor, vendor } = await requireMenuAccess(id);
  const updated = await prisma.menu.update({
    where: { id: menu.id },
    data: parseInput(menuUpdateSchema, data),
  });
  await cleanupUnusedImages([menu.image], [vendor.userId, actor.id]);
  return updated;
}

export async function deleteMenuItem(id: string) {
  const { menu, actor, vendor } = await requireMenuAccess(id);
  const deleted = await prisma.menu.delete({
    where: { id: menu.id },
  });
  await cleanupUnusedImages([menu.image], [vendor.userId, actor.id]);
  return deleted;
}

export async function updateOrderStatus(orderId: string, status: string) {
  const order = await prisma.order.findUnique({
    where: { id: String(orderId) },
    select: { vendorId: true },
  });
  if (!order) throw new Error("Pesanan tidak ditemukan.");
  await requireVendorAccess(order.vendorId);

  return await prisma.order.update({
    where: { id: orderId },
    data: { status },
  });
}

export async function updateMealPlanItemStatusAction(itemId: string, status: string) {
  await requireRole("vendor", "admin");
  const item = await prisma.mealPlanItem.findUnique({
    where: { id: String(itemId) },
    select: { menu: { select: { vendorId: true } } },
  });
  if (!item) throw new Error("Item tidak ditemukan.");
  await requireVendorAccess(item.menu.vendorId);

  const updated = await prisma.mealPlanItem.update({
    where: { id: itemId },
    data: { 
      status,
      ...(status === "PICKED_UP" || status === "DELIVERED" ? { paymentStatus: "PAID" } : {})
    },
  });

  if (updated.mealPlanId) {
    await checkAndUpdateMealPlanStatus(updated.mealPlanId);
  }
  
  const { revalidatePath } = await import("next/cache");
  revalidatePath("/vendor/orders");
  revalidatePath("/vendor/schedule");
  revalidatePath("/dashboard");
  revalidatePath("/profile");
  return updated;
}

export async function createAdvertisementAction(data: {
  vendorId: string;
  title: string;
  description?: string;
  imageUrl?: string;
  targetUrl?: string;
}) {
  const { vendor } = await requireVendorAccess(data.vendorId);

  if (vendor.plan !== "PREMIUM") {
    throw new Error("Akses Ditolak: Hanya vendor dengan paket PREMIUM yang dapat memasang iklan.");
  }

  const ad = await prisma.advertisement.create({
    data: { ...parseInput(advertisementSchema, data), vendorId: vendor.id },
  });

  const { revalidatePath } = await import("next/cache");
  revalidatePath("/dashboard");
  revalidatePath("/vendor/advertisements");
  return ad;
}

export async function updateAdvertisementAction(
  adId: string,
  data: Partial<{
    title: string;
    description: string;
    imageUrl: string;
    targetUrl: string;
    isActive: boolean;
  }>
) {
  const { ad: previous, actor, vendor } = await requireAdvertisementAccess(adId);
  const ad = await prisma.advertisement.update({
    where: { id: previous.id },
    data: parseInput(advertisementUpdateSchema, data),
  });
  await cleanupUnusedImages([previous.imageUrl], [vendor.userId, actor.id]);

  const { revalidatePath } = await import("next/cache");
  revalidatePath("/dashboard");
  revalidatePath("/vendor/advertisements");
  return ad;
}

export async function deleteAdvertisementAction(adId: string) {
  const { ad: previous, actor, vendor } = await requireAdvertisementAccess(adId);
  const ad = await prisma.advertisement.delete({
    where: { id: previous.id },
  });
  await cleanupUnusedImages([previous.imageUrl], [vendor.userId, actor.id]);

  const { revalidatePath } = await import("next/cache");
  revalidatePath("/dashboard");
  revalidatePath("/vendor/advertisements");
  return ad;
}

export async function submitReview(data: {
  vendorId: string;
  rating: number;
  comment?: string;
}) {
  const { id: userId } = await requireUser();
  const { vendorId, rating, comment } = data;

  if (!vendorId || !(rating >= 1 && rating <= 5)) {
    throw new Error("Data review tidak valid");
  }

  // Upsert: update if exists, create otherwise
  const existing = await prisma.review.findFirst({ where: { userId, vendorId } });

  let review;
  if (existing) {
    review = await prisma.review.update({
      where: { id: existing.id },
      data: { rating: Math.round(rating), comment: comment || null },
    });
  } else {
    review = await prisma.review.create({
      data: { userId, vendorId, rating: Math.round(rating), comment: comment || null },
    });
  }

  // Recalculate vendor average rating
  const aggregate = await prisma.review.aggregate({
    where: { vendorId },
    _avg: { rating: true },
    _count: { rating: true },
  });

  const avgRating = Math.round((aggregate._avg.rating ?? 0) * 10) / 10;
  await prisma.vendor.update({
    where: { id: vendorId },
    data: { rating: avgRating },
  });

  const { revalidatePath } = await import("next/cache");
  revalidatePath("/vendors");
  revalidatePath("/vendor/dashboard");

  return { review, newAvgRating: avgRating, totalReviews: aggregate._count.rating };
}

export async function getVendorReviews(vendorId: string) {
  const reviews = await prisma.review.findMany({
    where: { vendorId },
    orderBy: { createdAt: "desc" },
    include: {
      user: { select: { id: true, name: true, image: true } },
    },
  });

  const aggregate = await prisma.review.aggregate({
    where: { vendorId },
    _avg: { rating: true },
    _count: { rating: true },
  });

  return {
    reviews,
    avgRating: Math.round((aggregate._avg.rating ?? 0) * 10) / 10,
    totalReviews: aggregate._count.rating,
  };
}
