"use server";

import { prisma } from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/session-guard";
import { cleanupUnusedImages } from "@/lib/storage";

export async function getAdminMetrics() {
  await requireRole("admin");
  const totalUsers = await prisma.user.count();
  const totalVendors = await prisma.vendor.count({ where: { isActive: true } });
  const totalMenus = await prisma.menu.count();
  const totalSubscriptions = await prisma.vendorSubscription.count({ where: { status: "ACTIVE" } });

  const activeSubscriptions = await prisma.vendorSubscription.findMany({
    where: { status: "ACTIVE" }
  });
  const totalRevenue = activeSubscriptions.reduce((sum, sub) => sum + sub.amount, 0);

  return {
    totalUsers,
    totalVendors,
    totalMenus,
    totalSubscriptions,
    totalRevenue,
  };
}

export async function getAdminVendors() {
  await requireRole("admin");
  return await prisma.vendor.findMany({
    include: {
      user: {
        select: { email: true }
      },
      _count: {
        select: { menus: true }
      }
    },
    orderBy: { createdAt: "desc" }
  });
}

export async function toggleVendorVerification(vendorId: string, currentStatus: boolean) {
  await requireRole("admin");
  const updated = await prisma.vendor.update({
    where: { id: vendorId },
    data: { isVerified: !currentStatus }
  });
  revalidatePath("/admin/dashboard");
  return updated;
}

export async function updateVendorPlan(vendorId: string, plan: string) {
  await requireRole("admin");
  const updated = await prisma.vendor.update({
    where: { id: vendorId },
    data: { 
      plan,
      subscriptionStatus: plan === "PREMIUM" ? "ACTIVE" : "INACTIVE",
      subscriptionExpiresAt: plan === "PREMIUM" ? new Date(Date.now() + 30 * 24 * 60 * 60 * 1000) : null
    }
  });
  revalidatePath("/admin/dashboard");
  revalidatePath("/vendor/dashboard");
  return updated;
}

export async function deleteVendor(vendorId: string) {
  await requireRole("admin");
  // First locate vendor userId
  const vendor = await prisma.vendor.findUnique({
    where: { id: vendorId },
    select: { userId: true, logo: true, banner: true, advertisements: { select: { imageUrl: true } } }
  });

  if (vendor) {
    // Revert role of user to "user"
    await prisma.user.update({
      where: { id: vendor.userId },
      data: { role: "user" }
    });
  }

  const deleted = await prisma.vendor.delete({
    where: { id: vendorId }
  });
  if (vendor) {
    await cleanupUnusedImages(
      [vendor.logo, vendor.banner, ...vendor.advertisements.map((ad) => ad.imageUrl)],
      [vendor.userId]
    );
  }
  revalidatePath("/admin/dashboard");
  return deleted;
}

export async function getAdminUsers() {
  await requireRole("admin");
  return await prisma.user.findMany({
    orderBy: { createdAt: "desc" }
  });
}

export async function updateUserRole(userId: string, role: string) {
  const actor = await requireRole("admin");
  if (!["user", "vendor", "admin"].includes(role)) {
    throw new Error("Role tidak dikenal.");
  }
  if (userId === actor.id) {
    throw new Error("Kamu tidak dapat mengubah role akunmu sendiri.");
  }
  const updated = await prisma.user.update({
    where: { id: userId },
    data: { role }
  });
  revalidatePath("/admin/dashboard");
  return updated;
}

export async function deleteUser(userId: string) {
  await requireRole("admin");
  const deleted = await prisma.user.delete({
    where: { id: userId }
  });
  revalidatePath("/admin/dashboard");
  return deleted;
}

export async function getAdminMenus() {
  await requireRole("admin");
  return await prisma.menu.findMany({
    include: {
      vendor: {
        select: { name: true }
      }
    },
    orderBy: { name: "asc" }
  });
}

export async function toggleMenuAvailability(menuId: string, currentStatus: boolean) {
  await requireRole("admin");
  const updated = await prisma.menu.update({
    where: { id: menuId },
    data: { isAvailable: !currentStatus }
  });
  revalidatePath("/admin/dashboard");
  revalidatePath("/menus");
  return updated;
}

export async function deleteMenu(menuId: string) {
  await requireRole("admin");
  const { vendor, ...deleted } = await prisma.menu.delete({
    where: { id: menuId },
    include: { vendor: { select: { userId: true } } }
  });
  await cleanupUnusedImages([deleted.image], [vendor.userId]);
  revalidatePath("/admin/dashboard");
  revalidatePath("/menus");
  return deleted;
}

export async function getAdminUserAiPreferences() {
  await requireRole("admin");
  return await prisma.user.findMany({
    select: {
      id: true,
      name: true,
      email: true,
      bodyGoal: true,
      dailyBudget: true,
      allergies: true,
      preferences: true,
      gender: true,
      age: true,
      height: true,
      weight: true
    },
    orderBy: { name: "asc" }
  });
}

export async function updateUserAiPreferences(
  userId: string,
  data: {
    dailyBudget: number;
    bodyGoal: string;
    allergies: string[];
    preferences: string[];
  }
) {
  await requireRole("admin");
  const updated = await prisma.user.update({
    where: { id: userId },
    data: {
      dailyBudget: data.dailyBudget,
      bodyGoal: data.bodyGoal,
      allergies: data.allergies,
      preferences: data.preferences
    }
  });
  revalidatePath("/admin/dashboard");
  revalidatePath("/dashboard");
  revalidatePath("/profile");
  return updated;
}

// ─────────────────────────────────────────────
// Subscription Pricing Management
// ─────────────────────────────────────────────

export async function getSubscriptionPricing() {
  await requireRole("admin");
  // Return active pricing, or create default if none exists
  let pricing = await prisma.subscriptionPricing.findFirst({
    where: { isActive: true },
    orderBy: { updatedAt: "desc" },
  });

  if (!pricing) {
    pricing = await prisma.subscriptionPricing.create({
      data: {
        name: "Premium Partner",
        price: 99000,
        description: "Dapatkan eksposur maksimal dan fitur tanpa batas.",
        durationDays: 30,
        isActive: true,
      },
    });
  }

  return pricing;
}

export async function updateSubscriptionPricing(data: {
  id: string;
  name: string;
  price: number;
  description: string;
  durationDays: number;
}) {
  const actor = await requireRole("admin");
  const updated = await prisma.subscriptionPricing.update({
    where: { id: data.id },
    data: {
      name: data.name,
      price: data.price,
      description: data.description,
      durationDays: data.durationDays,
      updatedBy: actor.id,
    },
  });
  revalidatePath("/admin/dashboard");
  revalidatePath("/vendor/subscription");
  return updated;
}

// ─────────────────────────────────────────────
// Admin: All Vendor Subscriptions History
// ─────────────────────────────────────────────

export async function getAdminSubscriptions() {
  await requireRole("admin");
  return await prisma.vendorSubscription.findMany({
    include: {
      vendor: {
        select: {
          name: true,
          user: { select: { email: true } },
        },
      },
    },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
}

// ─────────────────────────────────────────────
// Admin: User Premium Management
// ─────────────────────────────────────────────

export async function getAdminUsersWithPremium() {
  await requireRole("admin");
  return await prisma.user.findMany({
    where: { role: "user" },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      name: true,
      email: true,
      image: true,
      createdAt: true,
      role: true,
      bodyGoal: true,
      premiumPlan: true,
      premiumStatus: true,
      premiumExpiresAt: true,
      premiumOrderId: true,
      _count: {
        select: { premiumSubscriptions: true },
      },
    },
  });
}

export async function updateUserPremiumPlan(
  userId: string,
  plan: string
) {
  await requireRole("admin");
  const isPremium = plan === "PREMIUM";
  const updated = await prisma.user.update({
    where: { id: userId },
    data: {
      premiumPlan: plan,
      premiumStatus: isPremium ? "ACTIVE" : "INACTIVE",
      premiumExpiresAt: isPremium
        ? new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)
        : null,
    },
  });
  revalidatePath("/admin/users");
  revalidatePath("/admin/user-premium");
  revalidatePath("/dashboard");
  revalidatePath("/profile");
  return updated;
}

export async function getUserPremiumPricingAdmin() {
  await requireRole("admin");
  let pricing = await prisma.userPremiumPricing.findFirst({
    where: { isActive: true },
    orderBy: { updatedAt: "desc" },
  });

  if (!pricing) {
    pricing = await prisma.userPremiumPricing.create({
      data: {
        name: "Mealit Premium",
        price: 29000,
        description: "Akses semua fitur premium Mealit tanpa batas.",
        durationDays: 30,
        benefits: [
          "AI Chat asisten nutrisi",
          "Meal Planner Mingguan & Bulanan",
          "Notifikasi pengingat makan",
          "Kelola preferensi & alergi",
        ],
        isActive: true,
      },
    });
  }

  return pricing;
}

export async function updateUserPremiumPricing(data: {
  id: string;
  name: string;
  price: number;
  description: string;
  durationDays: number;
  benefits: string[];
}) {
  const actor = await requireRole("admin");
  const updated = await prisma.userPremiumPricing.update({
    where: { id: data.id },
    data: {
      name: data.name,
      price: data.price,
      description: data.description,
      durationDays: data.durationDays,
      benefits: data.benefits,
      updatedBy: actor.id,
    },
  });
  revalidatePath("/admin/user-premium");
  revalidatePath("/premium");
  return updated;
}

export async function getAdminUserPremiumSubscriptions() {
  await requireRole("admin");
  return await prisma.userPremiumSubscription.findMany({
    include: {
      user: {
        select: { name: true, email: true },
      },
    },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
}

