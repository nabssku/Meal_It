"use server";

import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { revalidatePath } from "next/cache";
import { sendPushNotificationAction } from "@/app/actions/push-actions";

// Helper: get vendor ID from session
async function getVendorId(): Promise<string | null> {
  const session = await auth();
  if (!session?.user?.id) return null;
  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { vendor: { select: { id: true } } },
  });
  return user?.vendor?.id || null;
}

// ─────────────────────────────────────────────
// Accept Order
// ─────────────────────────────────────────────

export async function acceptOrderAction(orderId: string): Promise<{ success: boolean; error?: string }> {
  try {
    const vendorId = await getVendorId();
    if (!vendorId) return { success: false, error: "Unauthorized" };

    const order = await prisma.order.findFirst({
      where: { id: orderId, vendorId },
      include: { vendor: { select: { name: true } } },
    });

    if (!order) return { success: false, error: "Pesanan tidak ditemukan." };
    if (order.status !== "PENDING" && order.status !== "CONFIRMED") {
      return { success: false, error: "Pesanan tidak dapat diterima karena statusnya bukan PENDING." };
    }

    // For cash orders, accept means moving to CONFIRMED → PROCESSING
    // For BorderPay orders, they should already be CONFIRMED after webhook
    await prisma.order.update({
      where: { id: orderId },
      data: {
        status: "PROCESSING",
        trackingStatus: "PREPARING",
      },
    });

    await prisma.orderStatusLog.create({
      data: {
        orderId,
        status: "PROCESSING",
        message: "Pesanan diterima oleh vendor. Makanan sedang disiapkan.",
      },
    });

    // Send push notification to user
    await sendPushNotificationAction(order.userId, {
      title: "Pesanan Diproses 🍳",
      body: `Pesananmu telah diterima oleh ${order.vendor.name} dan sedang disiapkan.`,
      url: "/orders",
    }).catch((err) => console.error("Push notify error:", err));

    revalidatePath("/vendor/orders");
    revalidatePath("/orders");
    revalidatePath("/dashboard");

    return { success: true };
  } catch (error: unknown) {
    const err = error as Error;
    return { success: false, error: err.message };
  }
}

// ─────────────────────────────────────────────
// Reject Order (with valid reason)
// ─────────────────────────────────────────────

export async function rejectOrderAction(
  orderId: string,
  reason: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const vendorId = await getVendorId();
    if (!vendorId) return { success: false, error: "Unauthorized" };

    if (!reason || reason.trim().length < 10) {
      return { success: false, error: "Alasan penolakan harus minimal 10 karakter dan valid." };
    }

    const order = await prisma.order.findFirst({
      where: { id: orderId, vendorId },
      include: { vendor: { select: { name: true } } },
    });

    if (!order) return { success: false, error: "Pesanan tidak ditemukan." };
    if (!["PENDING", "CONFIRMED"].includes(order.status)) {
      return { success: false, error: "Pesanan tidak dapat ditolak karena sudah diproses." };
    }

    await prisma.order.update({
      where: { id: orderId },
      data: {
        status: "REJECTED",
        rejectionReason: reason.trim(),
      },
    });

    await prisma.orderStatusLog.create({
      data: {
        orderId,
        status: "REJECTED",
        message: `Pesanan ditolak oleh vendor. Alasan: ${reason.trim()}`,
      },
    });

    // Send push notification to user
    await sendPushNotificationAction(order.userId, {
      title: "Pesanan Ditolak 😞",
      body: `Pesananmu di ${order.vendor.name} ditolak. Alasan: ${reason.trim()}`,
      url: "/orders",
    }).catch((err) => console.error("Push notify error:", err));

    // TODO: If paid via BorderPay, initiate refund (future feature)

    revalidatePath("/vendor/orders");
    revalidatePath("/orders");
    revalidatePath("/dashboard");

    return { success: true };
  } catch (error: unknown) {
    const err = error as Error;
    return { success: false, error: err.message };
  }
}

// ─────────────────────────────────────────────
// Update Order Tracking (Vendor updates delivery position)
// ─────────────────────────────────────────────

export async function updateOrderTrackingAction(
  orderId: string,
  lat: number,
  lng: number,
  trackingStatus: "PREPARING" | "ON_THE_WAY" | "NEAR_LOCATION" | "ARRIVED"
): Promise<{ success: boolean; error?: string }> {
  try {
    const vendorId = await getVendorId();
    if (!vendorId) return { success: false, error: "Unauthorized" };

    const order = await prisma.order.findFirst({
      where: { id: orderId, vendorId },
      include: { vendor: { select: { name: true } } },
    });

    if (!order) return { success: false, error: "Pesanan tidak ditemukan." };

    const statusMessages: Record<string, string> = {
      PREPARING: "Makanan sedang disiapkan di dapur vendor.",
      ON_THE_WAY: "Makanan sedang dalam perjalanan menuju lokasi Anda.",
      NEAR_LOCATION: "Pengantar sudah dekat dengan lokasi Anda!",
      ARRIVED: "Pengantar sudah tiba di lokasi Anda.",
    };

    await prisma.order.update({
      where: { id: orderId },
      data: {
        currentLat: lat,
        currentLng: lng,
        trackingStatus,
        status: trackingStatus === "ON_THE_WAY" ? "ON_DELIVERY" : order.status,
      },
    });

    await prisma.orderStatusLog.create({
      data: {
        orderId,
        status: trackingStatus,
        message: statusMessages[trackingStatus] || "Status diperbarui.",
        latitude: lat,
        longitude: lng,
      },
    });

    // Send push notification to user
    await sendPushNotificationAction(order.userId, {
      title: "Update Pengantaran 🚚",
      body: statusMessages[trackingStatus] || "Status pesananmu diperbarui.",
      url: "/orders",
    }).catch((err) => console.error("Push notify error:", err));

    revalidatePath("/orders");
    revalidatePath("/vendor/orders");

    return { success: true };
  } catch (error: unknown) {
    const err = error as Error;
    return { success: false, error: err.message };
  }
}

// ─────────────────────────────────────────────
// Mark Order as Ready for Pickup
// ─────────────────────────────────────────────

export async function markOrderReadyAction(orderId: string): Promise<{ success: boolean; error?: string }> {
  try {
    const vendorId = await getVendorId();
    if (!vendorId) return { success: false, error: "Unauthorized" };

    const order = await prisma.order.findFirst({
      where: { id: orderId, vendorId },
      include: { vendor: { select: { name: true } } },
    });

    if (!order) return { success: false, error: "Pesanan tidak ditemukan." };

    await prisma.order.update({
      where: { id: orderId },
      data: {
        status: "READY",
        trackingStatus: "PREPARING",
      },
    });

    await prisma.orderStatusLog.create({
      data: {
        orderId,
        status: "READY",
        message: "Makanan sudah siap. Menunggu pengambilan/pengiriman.",
      },
    });

    // Send push notification to user
    await sendPushNotificationAction(order.userId, {
      title: "Pesanan Siap Diambil! 📍",
      body: `Menu sehatmu di ${order.vendor.name} sudah siap. Silakan ambil pesananmu.`,
      url: "/orders",
    }).catch((err) => console.error("Push notify error:", err));

    revalidatePath("/vendor/orders");
    revalidatePath("/orders");

    return { success: true };
  } catch (error: unknown) {
    const err = error as Error;
    return { success: false, error: err.message };
  }
}

// ─────────────────────────────────────────────
// Complete Delivery / Pickup
// ─────────────────────────────────────────────

export async function completeDeliveryAction(orderId: string): Promise<{ success: boolean; error?: string }> {
  try {
    const vendorId = await getVendorId();
    if (!vendorId) return { success: false, error: "Unauthorized" };

    const order = await prisma.order.findFirst({
      where: { id: orderId, vendorId },
      include: { vendor: { select: { name: true } } },
    });

    if (!order) return { success: false, error: "Pesanan tidak ditemukan." };

    await prisma.order.update({
      where: { id: orderId },
      data: {
        status: "COMPLETED",
        trackingStatus: "ARRIVED",
        paymentStatus: "PAID", // Cash orders marked as paid on completion
      },
    });

    await prisma.orderStatusLog.create({
      data: {
        orderId,
        status: "COMPLETED",
        message: order.deliveryMethod === "DELIVERY"
          ? "Makanan telah berhasil diantarkan."
          : "Makanan telah diambil oleh pelanggan.",
      },
    });

    // Send push notification to user
    const msg = order.deliveryMethod === "DELIVERY"
      ? "Makanan telah berhasil diantarkan. Nikmati hidangan sehatmu!"
      : "Makanan telah selesai diambil. Terima kasih!";

    await sendPushNotificationAction(order.userId, {
      title: "Pesanan Selesai! 🎉",
      body: msg,
      url: "/orders",
    }).catch((err) => console.error("Push notify error:", err));

    revalidatePath("/vendor/orders");
    revalidatePath("/orders");
    revalidatePath("/dashboard");

    return { success: true };
  } catch (error: unknown) {
    const err = error as Error;
    return { success: false, error: err.message };
  }
}

// ─────────────────────────────────────────────
// Get Vendor Orders (for vendor portal)
// ─────────────────────────────────────────────

export async function getVendorOrdersAction(tab: string = "incoming") {
  const vendorId = await getVendorId();
  if (!vendorId) return [];

  const statusFilter: Record<string, string[]> = {
    incoming: ["PENDING", "CONFIRMED"],
    inprogress: ["PROCESSING", "READY", "ON_DELIVERY"],
    completed: ["COMPLETED", "REJECTED", "CANCELLED"],
  };

  return prisma.order.findMany({
    where: {
      vendorId,
      status: { in: statusFilter[tab] || statusFilter.incoming },
    },
    include: {
      user: {
        select: {
          id: true,
          name: true,
          image: true,
          email: true,
          address: true,
          latitude: true,
          longitude: true,
        },
      },
      items: { include: { menu: { select: { name: true, image: true, price: true } } } },
      statusLogs: { orderBy: { createdAt: "desc" }, take: 1 },
    },
    orderBy: { createdAt: "desc" },
  });
}
