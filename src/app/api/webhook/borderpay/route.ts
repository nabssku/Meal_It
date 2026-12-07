import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getPayment } from "@/lib/borderpay";

/**
 * Webhook BorderPay.
 * Docs: https://borderpay.id/docs/webhook.md
 *
 * 4 aturan wajib:
 * 1. Verifikasi header `x-borderpay-token` = BORDERPAY_WEBHOOK_TOKEN.
 * 2. Idempoten — reference_id yang sudah diproses diabaikan.
 * 3. Balas 200 setelah data tersimpan.
 * 4. Cocokkan via reference_id & pastikan data.status === "paid".
 */

const WEBHOOK_TOKEN = process.env.BORDERPAY_WEBHOOK_TOKEN;

export async function POST(request: Request) {
  try {
    // 1. Verifikasi pengirim
    const token = request.headers.get("x-borderpay-token");
    if (!WEBHOOK_TOKEN || token !== WEBHOOK_TOKEN) {
      console.warn("[BorderPay Webhook] Token tidak cocok.");
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const payload = await request.json().catch(() => null);
    const event = payload?.event;
    const data = payload?.data ?? {};
    const referenceId: string | undefined = data.reference_id;
    const method: string | undefined = data.method;

    console.log("[BorderPay Webhook] Event:", event, "ref:", referenceId);

    // 4. Hanya proses status paid
    if (data.status !== "paid") {
      return NextResponse.json({ success: true, message: "Ignored non-paid status" }, { status: 200 });
    }
    if (!referenceId) {
      return NextResponse.json({ error: "Missing reference_id" }, { status: 400 });
    }

    // Cocokkan nominal via GET status (order_amount = tagihan asli)
    const payment = await getPayment(referenceId);
    const orderAmount = payment?.order_amount ?? data.amount;

    if (referenceId.startsWith("SUB_")) {
      return handleSubscription({ referenceId, orderAmount, method });
    }
    if (referenceId.startsWith("UPREM_")) {
      return handleUserPremium({ referenceId, orderAmount, method });
    }
    if (referenceId.startsWith("ORD_")) {
      return handleOrder({ referenceId, orderAmount, method });
    }
    if (referenceId.startsWith("MP_")) {
      return handleMealPlanItems({ referenceId, orderAmount, method });
    }

    console.warn("[BorderPay Webhook] Prefix reference tidak dikenal:", referenceId);
    return NextResponse.json({ error: "Unknown reference type" }, { status: 400 });
  } catch (error: any) {
    console.error("[BorderPay Webhook] Error:", error);
    return NextResponse.json(
      { error: error.message || "Webhook processing failed" },
      { status: 500 }
    );
  }
}

async function handleSubscription({
  referenceId,
  orderAmount,
  method,
}: {
  referenceId: string;
  orderAmount?: number;
  method?: string;
}) {
  const sub = await prisma.vendorSubscription.findUnique({ where: { orderId: referenceId } });
  if (!sub) {
    console.warn("[BorderPay Webhook] Subscription tidak ditemukan:", referenceId);
    return NextResponse.json({ error: "Transaction record not found" }, { status: 404 });
  }

  // Idempoten
  if (sub.status === "ACTIVE") {
    return NextResponse.json({ success: true, message: "Already processed" }, { status: 200 });
  }

  if (orderAmount && orderAmount !== sub.amount) {
    console.warn("[BorderPay Webhook] Amount mismatch SUB. Expected:", sub.amount, "Got:", orderAmount);
    return NextResponse.json({ error: "Amount mismatch" }, { status: 400 });
  }

  const pricing = await prisma.subscriptionPricing.findFirst({
    where: { isActive: true },
    orderBy: { updatedAt: "desc" },
  });
  const durationDays = pricing?.durationDays ?? 30;

  await prisma.vendor.update({
    where: { id: sub.vendorId },
    data: {
      plan: "PREMIUM",
      subscriptionStatus: "ACTIVE",
      subscriptionExpiresAt: new Date(Date.now() + durationDays * 24 * 60 * 60 * 1000),
      subscriptionOrderId: referenceId,
    },
  });

  await prisma.vendorSubscription.update({
    where: { orderId: referenceId },
    data: { status: "ACTIVE", paymentStatus: "PAID", paymentMethod: method || "qris" },
  });

  return NextResponse.json({ success: true, message: "Subscription activated." }, { status: 200 });
}

async function handleUserPremium({
  referenceId,
  orderAmount,
  method,
}: {
  referenceId: string;
  orderAmount?: number;
  method?: string;
}) {
  const sub = await prisma.userPremiumSubscription.findUnique({ where: { orderId: referenceId } });
  if (!sub) {
    console.warn("[BorderPay Webhook] User premium tidak ditemukan:", referenceId);
    return NextResponse.json({ error: "Transaction record not found" }, { status: 404 });
  }

  if (sub.status === "ACTIVE") {
    return NextResponse.json({ success: true, message: "Already processed" }, { status: 200 });
  }

  if (orderAmount && orderAmount !== sub.amount) {
    console.warn("[BorderPay Webhook] Amount mismatch UPREM. Expected:", sub.amount, "Got:", orderAmount);
    return NextResponse.json({ error: "Amount mismatch" }, { status: 400 });
  }

  const pricing = await prisma.userPremiumPricing.findFirst({
    where: { isActive: true },
    orderBy: { updatedAt: "desc" },
  });
  const durationDays = pricing?.durationDays ?? sub.durationDays ?? 30;

  await prisma.user.update({
    where: { id: sub.userId },
    data: {
      premiumPlan: "PREMIUM",
      premiumStatus: "ACTIVE",
      premiumExpiresAt: new Date(Date.now() + durationDays * 24 * 60 * 60 * 1000),
      premiumOrderId: referenceId,
    },
  });

  await prisma.userPremiumSubscription.update({
    where: { orderId: referenceId },
    data: { status: "ACTIVE", paymentStatus: "PAID", paymentMethod: method || "qris" },
  });

  const { revalidatePath } = await import("next/cache");
  revalidatePath("/premium");
  revalidatePath("/profile");
  revalidatePath("/dashboard");

  return NextResponse.json({ success: true, message: "User premium activated." }, { status: 200 });
}

async function handleOrder({
  referenceId,
  orderAmount,
  method,
}: {
  referenceId: string;
  orderAmount?: number;
  method?: string;
}) {
  const order = await prisma.order.findUnique({ where: { paymentOrderId: referenceId } });
  if (!order) {
    console.warn("[BorderPay Webhook] Order tidak ditemukan:", referenceId);
    return NextResponse.json({ error: "Order not found" }, { status: 404 });
  }

  if (order.paymentStatus === "PAID") {
    return NextResponse.json({ success: true, message: "Already processed" }, { status: 200 });
  }

  if (orderAmount && orderAmount !== order.totalAmount) {
    console.warn("[BorderPay Webhook] Amount mismatch ORD. Expected:", order.totalAmount, "Got:", orderAmount);
    return NextResponse.json({ error: "Amount mismatch" }, { status: 400 });
  }

  await prisma.order.update({
    where: { id: order.id },
    data: { paymentStatus: "PAID", status: "CONFIRMED" },
  });

  await prisma.orderStatusLog.create({
    data: {
      orderId: order.id,
      status: "CONFIRMED",
      message: `Pembayaran berhasil via ${method || "online"}. Pesanan dikonfirmasi.`,
    },
  });

  const { revalidatePath } = await import("next/cache");
  revalidatePath("/orders");
  revalidatePath("/vendor/orders");

  return NextResponse.json({ success: true, message: "Order payment confirmed." }, { status: 200 });
}

async function handleMealPlanItems({
  referenceId,
  orderAmount,
  method,
}: {
  referenceId: string;
  orderAmount?: number;
  method?: string;
}) {
  // Format: MP_<mealPlanId>_<rand>
  const parts = referenceId.split("_");
  const planId = parts[1];
  if (!planId) {
    return NextResponse.json({ error: "Invalid MealPlan reference" }, { status: 400 });
  }

  const items = await prisma.mealPlanItem.findMany({
    where: { mealPlanId: planId },
    include: { menu: true },
  });

  if (items.length === 0) {
    console.warn("[BorderPay Webhook] MealPlanItem tidak ditemukan:", planId);
    return NextResponse.json({ error: "MealPlanItems not found" }, { status: 404 });
  }

  const allPaid = items.every((item) => item.paymentStatus === "PAID");
  if (allPaid) {
    return NextResponse.json({ success: true, message: "Already processed" }, { status: 200 });
  }

  // Nominal pembayaran mencakup item QRIS saja (WALLET sudah lunas, CASH dibayar tunai)
  const qrisItems = items.filter((item) => item.paymentMethod === "QRIS");
  const expectedAmount = qrisItems.reduce((sum, item) => sum + item.menu.price, 0);
  if (orderAmount && expectedAmount > 0 && orderAmount !== expectedAmount) {
    console.warn("[BorderPay Webhook] Amount mismatch MP. Expected:", expectedAmount, "Got:", orderAmount);
    return NextResponse.json({ error: "Amount mismatch" }, { status: 400 });
  }

  await prisma.mealPlanItem.updateMany({
    where: { mealPlanId: planId, paymentMethod: "QRIS" },
    data: { paymentStatus: "PAID", status: "CONFIRMED", paymentMethod: method ? method.toUpperCase() : "QRIS" },
  });

  const { revalidatePath } = await import("next/cache");
  revalidatePath("/dashboard");
  revalidatePath("/history");
  revalidatePath("/meal-planner");

  return NextResponse.json({ success: true, message: "MealPlanItems payment confirmed." }, { status: 200 });
}
