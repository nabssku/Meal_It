"use server";

import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { requireRole } from "@/lib/session-guard";
import { broadcastPush, sendPushToUser, type PushPayload } from "@/lib/push";

export async function subscribeToPushAction(subscription: {
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
}) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return { success: false, error: "Authentication required" };
    }

    const userId = session.user.id;

    // Save or update subscription in DB
    await prisma.pushSubscription.upsert({
      where: { endpoint: subscription.endpoint },
      update: {
        userId,
        p256dh: subscription.keys.p256dh,
        auth: subscription.keys.auth,
      },
      create: {
        userId,
        endpoint: subscription.endpoint,
        p256dh: subscription.keys.p256dh,
        auth: subscription.keys.auth,
      },
    });

    return { success: true };
  } catch (error: any) {
    console.error("Error in subscribeToPushAction:", error);
    return { success: false, error: error.message || "Failed to register subscription" };
  }
}

export async function unsubscribeFromPushAction(endpoint: string) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return { success: false, error: "Authentication required" };
    }

    await prisma.pushSubscription.deleteMany({
      where: {
        endpoint,
        userId: session.user.id,
      },
    });

    return { success: true };
  } catch (error: any) {
    console.error("Error in unsubscribeFromPushAction:", error);
    return { success: false, error: error.message || "Failed to remove subscription" };
  }
}

export async function sendPushNotificationAction(userId: string, payload: PushPayload) {
  try {
    await requireRole("admin");
    return await sendPushToUser(userId, payload);
  } catch (error: any) {
    console.error("Error in sendPushNotificationAction:", error);
    return { success: false, error: error.message || "Failed to send notifications" };
  }
}

export async function broadcastPushNotificationAction(payload: PushPayload) {
  try {
    await requireRole("admin");
    return await broadcastPush(payload);
  } catch (error: any) {
    console.error("Error in broadcastPushNotificationAction:", error);
    return { success: false, error: error.message || "Failed to broadcast notifications" };
  }
}

export async function getActiveSubscribersCountAction() {
  try {
    await requireRole("admin");
    const total = await prisma.pushSubscription.count();
    const uniqueUsers = await prisma.pushSubscription.groupBy({
      by: ["userId"],
    });
    return { success: true, total, uniqueUsers: uniqueUsers.length };
  } catch (error: any) {
    console.error("Error in getActiveSubscribersCountAction:", error);
    return { success: false, total: 0, uniqueUsers: 0 };
  }
}
