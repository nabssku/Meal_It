"use server";

import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { user_premium } from "@/flags";

const PROJECT_SLUG = process.env.PAKASIR_PROJECT_SLUG || "mealit";
const API_KEY = process.env.PAKASIR_API_KEY || "S2QRzaQPVDPAmDVdLw6oII9RsDnFtYsb";
const BASE_URL = process.env.AUTH_URL || "http://localhost:3000";

/**
 * Get active UserPremiumPricing from DB, or create default if none exists.
 */
export async function getUserPremiumPricing() {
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

/**
 * Get current user's premium status.
 */
export async function getUserPremiumStatus() {
  // Check Vercel Feature Flag first
  const isFlagEnabled = await user_premium();
  if (!isFlagEnabled) {
    return {
      isPremium: false,
      plan: "FREE",
      status: "INACTIVE",
      expiresAt: null,
      isFlagDisabled: true,
    };
  }

  const session = await auth();
  if (!session?.user?.id) throw new Error("Unauthorized");

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: {
      premiumPlan: true,
      premiumStatus: true,
      premiumExpiresAt: true,
      premiumOrderId: true,
    },
  });

  if (!user) throw new Error("User not found");

  // Check if expired
  if (
    user.premiumStatus === "ACTIVE" &&
    user.premiumExpiresAt &&
    new Date(user.premiumExpiresAt) < new Date()
  ) {
    // Auto-expire
    await prisma.user.update({
      where: { id: session.user.id },
      data: { premiumStatus: "EXPIRED" },
    });
    return {
      isPremium: false,
      plan: "FREE",
      status: "EXPIRED",
      expiresAt: user.premiumExpiresAt,
    };
  }

  return {
    isPremium: user.premiumStatus === "ACTIVE",
    plan: user.premiumPlan,
    status: user.premiumStatus,
    expiresAt: user.premiumExpiresAt,
  };
}

/**
 * Creates a Pakasir billing transaction for user premium subscription.
 */
export async function createUserPremiumBilling() {
  const isFlagEnabled = await user_premium();
  if (!isFlagEnabled) {
    throw new Error("Layanan premium sedang dinonaktifkan sementara.");
  }

  const session = await auth();
  if (!session?.user?.id) throw new Error("Unauthorized");

  try {
    const pricing = await getUserPremiumPricing();
    const amount = pricing.price;
    const orderId = `UPREM_${session.user.id}_${Date.now()}`;

    // Create pending subscription record
    await prisma.userPremiumSubscription.create({
      data: {
        userId: session.user.id,
        amount,
        orderId,
        status: "PENDING",
        paymentStatus: "PENDING",
        planName: pricing.name,
        durationDays: pricing.durationDays,
      },
    });

    // Update user premiumOrderId
    await prisma.user.update({
      where: { id: session.user.id },
      data: { premiumOrderId: orderId },
    });

    // Generate Pakasir payment URL
    const redirectUrl = `${BASE_URL}/premium?order_id=${orderId}`;
    const paymentUrl = `https://app.pakasir.com/pay/${PROJECT_SLUG}/${amount}?order_id=${orderId}&redirect=${encodeURIComponent(redirectUrl)}`;

    return {
      success: true,
      orderId,
      paymentUrl,
      amount,
    };
  } catch (error: any) {
    console.error("[createUserPremiumBilling] Error:", error);
    throw new Error(error.message || "Gagal membuat transaksi pembayaran.");
  }
}

/**
 * Verifies payment status via Pakasir API and upgrades user plan on success.
 */
export async function checkUserPremiumPaymentStatus(orderId: string) {
  try {
    const sub = await prisma.userPremiumSubscription.findUnique({
      where: { orderId },
      include: { user: true },
    });

    if (!sub) {
      return { success: false, message: "Transaksi tidak ditemukan." };
    }

    if (sub.status === "ACTIVE") {
      return { success: true, status: "ACTIVE", message: "Pembayaran sudah diverifikasi." };
    }

    // Call Pakasir API
    const checkUrl = `https://app.pakasir.com/api/transactiondetail?project=${PROJECT_SLUG}&amount=${sub.amount}&order_id=${orderId}&api_key=${API_KEY}`;
    const response = await fetch(checkUrl);
    const data = await response.json();

    if (data?.status === "completed" || data?.transaction?.status === "completed") {
      const pricing = await getUserPremiumPricing();
      const expiresAt = new Date(Date.now() + pricing.durationDays * 24 * 60 * 60 * 1000);

      await prisma.user.update({
        where: { id: sub.userId },
        data: {
          premiumPlan: "PREMIUM",
          premiumStatus: "ACTIVE",
          premiumExpiresAt: expiresAt,
          premiumOrderId: orderId,
        },
      });

      await prisma.userPremiumSubscription.update({
        where: { orderId },
        data: {
          status: "ACTIVE",
          paymentStatus: "PAID",
          paymentMethod: data.payment_method || "qris",
        },
      });

      revalidatePath("/premium");
      revalidatePath("/profile");
      revalidatePath("/dashboard");
      return { success: true, status: "ACTIVE", message: "Upgrade Premium berhasil!" };
    }

    return { success: false, status: sub.status, message: "Pembayaran masih diproses." };
  } catch (error: any) {
    console.error("[checkUserPremiumPaymentStatus] Error:", error);
    return { success: false, message: error.message || "Gagal verifikasi." };
  }
}

/**
 * Simulates sandbox payment for local development.
 */
export async function simulateUserPremiumSandbox(orderId: string) {
  try {
    const sub = await prisma.userPremiumSubscription.findUnique({ where: { orderId } });
    if (!sub) return { success: false, message: "Transaksi tidak ditemukan." };

    const pricing = await getUserPremiumPricing();

    // Try triggering Pakasir sandbox API
    try {
      await fetch("https://app.pakasir.com/api/paymentsimulation", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          project: PROJECT_SLUG,
          order_id: orderId,
          amount: sub.amount,
          api_key: API_KEY,
        }),
      });
    } catch (_) {
      // Fail silently
    }

    const expiresAt = new Date(Date.now() + pricing.durationDays * 24 * 60 * 60 * 1000);

    await prisma.user.update({
      where: { id: sub.userId },
      data: {
        premiumPlan: "PREMIUM",
        premiumStatus: "ACTIVE",
        premiumExpiresAt: expiresAt,
        premiumOrderId: orderId,
      },
    });

    await prisma.userPremiumSubscription.update({
      where: { orderId },
      data: {
        status: "ACTIVE",
        paymentStatus: "PAID",
        paymentMethod: "sandbox_qris",
      },
    });

    revalidatePath("/premium");
    revalidatePath("/profile");
    revalidatePath("/dashboard");
    return { success: true, message: "Simulasi pembayaran berhasil! Akun ditingkatkan ke PREMIUM." };
  } catch (error: any) {
    console.error("[simulateUserPremiumSandbox] Error:", error);
    return { success: false, message: error.message || "Gagal simulasi." };
  }
}
