"use server";

import { prisma } from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { requireVendorAccess } from "@/lib/session-guard";
import {
  createPayment,
  getPayment,
  simulatePayment,
  isSimulationAllowed,
  makeReferenceId,
} from "@/lib/borderpay";

const BASE_URL = process.env.AUTH_URL || "http://localhost:3000";

/**
 * Fetches the active subscription pricing from DB.
 * Falls back to default if none configured.
 */
async function getActivePricing() {
  const pricing = await prisma.subscriptionPricing.findFirst({
    where: { isActive: true },
    orderBy: { updatedAt: "desc" },
  });
  return pricing ?? { price: 99000, durationDays: 30, name: "Premium Partner" };
}

/**
 * Creates a new vendor subscription transaction and generates a BorderPay checkout URL.
 * Price is read from the SubscriptionPricing table (managed by admin).
 */
export async function createBorderPayBilling(vendorId: string) {
  try {
    await requireVendorAccess(vendorId);
    const pricing = await getActivePricing();
    const amount = pricing.price;
    const orderId = makeReferenceId("SUB", vendorId);

    // Create pending subscription record in DB
    const subscription = await prisma.vendorSubscription.create({
      data: {
        vendorId,
        amount,
        orderId,
        status: "PENDING",
        paymentStatus: "PENDING",
      },
    });

    // Create BorderPay transaction — tanpa `method` agar customer memilih
    // QRIS / Virtual Account / e-wallet di halaman checkout.
    const redirectUrl = `${BASE_URL}/vendor/subscription?order_id=${orderId}`;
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
      subscription,
    };
  } catch (error: any) {
    console.error("[createBorderPayBilling] Error:", error);
    throw new Error(error.message || "Gagal membuat transaksi pembayaran.");
  }
}

/**
 * Verifies a transaction status directly via BorderPay API and upgrades vendor plan on success.
 */
export async function checkBorderPayPaymentStatus(orderId: string) {
  try {
    const sub = await prisma.vendorSubscription.findUnique({
      where: { orderId },
      include: { vendor: true },
    });

    if (!sub) {
      return { success: false, message: "Transaksi tidak ditemukan." };
    }
    await requireVendorAccess(sub.vendorId);

    if (sub.status === "ACTIVE") {
      return { success: true, status: "ACTIVE", message: "Pembayaran sudah diverifikasi." };
    }

    const payment = await getPayment(orderId);
    if (!payment) {
      return { success: false, status: sub.status, message: "Gagal memeriksa status pembayaran." };
    }

    if (payment.status === "paid") {
      await activateVendorSubscription(sub.vendorId, orderId, payment.method);
      return { success: true, status: "ACTIVE", message: "Upgrade Premium berhasil!" };
    }

    return { success: false, status: sub.status, message: "Pembayaran masih diproses." };
  } catch (error: any) {
    console.error("[checkBorderPayPaymentStatus] Error:", error);
    return { success: false, message: error.message || "Gagal melakukan verifikasi." };
  }
}

/**
 * Simulates a BorderPay test payment (no real money) then upgrades the vendor.
 * For local development / sandbox testing.
 */
export async function simulateBorderPaySandbox(orderId: string) {
  try {
    if (!isSimulationAllowed()) {
      return { success: false, message: "Simulasi pembayaran tidak tersedia." };
    }
    const sub = await prisma.vendorSubscription.findUnique({ where: { orderId } });
    if (!sub) {
      return { success: false, message: "Transaksi tidak ditemukan." };
    }
    await requireVendorAccess(sub.vendorId);

    // Tandai lunas di BorderPay (mode test) → memicu webhook payment.paid.
    try {
      await simulatePayment(orderId);
    } catch (_) {
      // Fail silently — tetap lanjut upgrade lokal.
    }

    await activateVendorSubscription(sub.vendorId, orderId, "sandbox_qris");
    return { success: true, message: "Simulasi pembayaran berhasil! Vendor ditingkatkan ke PREMIUM." };
  } catch (error: any) {
    console.error("[simulateBorderPaySandbox] Error:", error);
    return { success: false, message: error.message || "Gagal melakukan simulasi." };
  }
}

/** Mengaktifkan langganan vendor setelah pembayaran terkonfirmasi. */
async function activateVendorSubscription(
  vendorId: string,
  orderId: string,
  paymentMethod?: string
) {
  const pricing = await getActivePricing();
  const durationDays = pricing?.durationDays ?? 30;

  await prisma.vendor.update({
    where: { id: vendorId },
    data: {
      plan: "PREMIUM",
      subscriptionStatus: "ACTIVE",
      subscriptionExpiresAt: new Date(Date.now() + durationDays * 24 * 60 * 60 * 1000),
      subscriptionOrderId: orderId,
    },
  });

  await prisma.vendorSubscription.update({
    where: { orderId },
    data: {
      status: "ACTIVE",
      paymentStatus: "PAID",
      paymentMethod: paymentMethod || "qris",
    },
  });

  revalidatePath("/vendor/dashboard");
  revalidatePath("/vendor/subscription");
}
