"use server";

import { auth } from "@/lib/auth";
import { requireUser } from "@/lib/session-guard";
import { prisma } from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { user_premium } from "@/flags";
import {
  createPayment,
  getPayment,
  simulatePayment,
  isSimulationAllowed,
  makeReferenceId,
} from "@/lib/borderpay";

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
 * Creates a BorderPay billing transaction for user premium subscription.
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
    const orderId = makeReferenceId("UPREM", session.user.id);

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

    // Create BorderPay transaction — customer memilih metode di checkout.
    const redirectUrl = `${BASE_URL}/premium?order_id=${orderId}`;
    const payment = await createPayment({
      amount,
      referenceId: orderId,
      returnUrl: redirectUrl,
    });

    return {
      success: true,
      orderId,
      paymentUrl: payment.pay_url ?? redirectUrl,
      amount,
    };
  } catch (error: any) {
    console.error("[createUserPremiumBilling] Error:", error);
    throw new Error(error.message || "Gagal membuat transaksi pembayaran.");
  }
}

/**
 * Verifies payment status via BorderPay API and upgrades user plan on success.
 */
export async function checkUserPremiumPaymentStatus(orderId: string) {
  try {
    const actor = await requireUser();
    const sub = await prisma.userPremiumSubscription.findUnique({
      where: { orderId },
      include: { user: true },
    });

    if (!sub || sub.userId !== actor.id) {
      return { success: false, message: "Transaksi tidak ditemukan." };
    }

    if (sub.status === "ACTIVE") {
      return { success: true, status: "ACTIVE", message: "Pembayaran sudah diverifikasi." };
    }

    const payment = await getPayment(orderId);
    if (!payment) {
      return { success: false, status: sub.status, message: "Gagal memeriksa status pembayaran." };
    }

    if (payment.status === "paid") {
      await activateUserPremium(sub.userId, orderId, payment.method);
      return { success: true, status: "ACTIVE", message: "Upgrade Premium berhasil!" };
    }

    return { success: false, status: sub.status, message: "Pembayaran masih diproses." };
  } catch (error: any) {
    console.error("[checkUserPremiumPaymentStatus] Error:", error);
    return { success: false, message: error.message || "Gagal verifikasi." };
  }
}

/**
 * Simulates sandbox payment for local development (BorderPay mode test).
 */
export async function simulateUserPremiumSandbox(orderId: string) {
  try {
    if (!isSimulationAllowed()) {
      return { success: false, message: "Simulasi pembayaran tidak tersedia." };
    }
    const actor = await requireUser();
    const sub = await prisma.userPremiumSubscription.findUnique({ where: { orderId } });
    if (!sub || sub.userId !== actor.id) return { success: false, message: "Transaksi tidak ditemukan." };

    // Tandai lunas di BorderPay (mode test) → memicu webhook payment.paid.
    try {
      await simulatePayment(orderId);
    } catch (_) {
      // Fail silently
    }

    await activateUserPremium(sub.userId, orderId, "sandbox_qris");
    return { success: true, message: "Simulasi pembayaran berhasil! Akun ditingkatkan ke PREMIUM." };
  } catch (error: any) {
    console.error("[simulateUserPremiumSandbox] Error:", error);
    return { success: false, message: error.message || "Gagal simulasi." };
  }
}

/** Mengaktifkan premium user setelah pembayaran terkonfirmasi. */
async function activateUserPremium(
  userId: string,
  orderId: string,
  paymentMethod?: string
) {
  const pricing = await getUserPremiumPricing();
  const expiresAt = new Date(Date.now() + pricing.durationDays * 24 * 60 * 60 * 1000);

  await prisma.user.update({
    where: { id: userId },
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
      paymentMethod: paymentMethod || "qris",
    },
  });

  revalidatePath("/premium");
  revalidatePath("/profile");
  revalidatePath("/dashboard");
}
