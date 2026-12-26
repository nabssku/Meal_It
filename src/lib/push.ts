import "server-only";
import webpush from "web-push";
import { prisma } from "@/lib/prisma";

/**
 * Pengiriman push notification untuk dipakai kode server yang sudah terotorisasi.
 * Sengaja bukan "use server" agar tidak bisa dipanggil dari browser.
 */

const vapidPublicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || "";
const vapidPrivateKey = process.env.VAPID_PRIVATE_KEY || "";
const vapidSubject = process.env.VAPID_SUBJECT || "mailto:admin@mealit.com";

if (vapidPublicKey && vapidPrivateKey) {
  webpush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey);
}

export type PushPayload = { title: string; body: string; url?: string };

type Subscription = { id: string; endpoint: string; p256dh: string; auth: string };

type PushResult = { success: boolean; successCount?: number; failCount?: number; error?: string };

async function deliver(subscriptions: Subscription[], payload: PushPayload): Promise<PushResult> {
  let successCount = 0;
  let failCount = 0;
  const payloadString = JSON.stringify(payload);

  for (const sub of subscriptions) {
    try {
      await webpush.sendNotification(
        { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
        payloadString
      );
      successCount++;
    } catch (err) {
      console.error("Failed to send push notification to endpoint:", sub.endpoint, err);
      // Delete expired/invalid subscriptions
      const statusCode = (err as { statusCode?: number }).statusCode;
      if (statusCode === 410 || statusCode === 404) {
        await prisma.pushSubscription.delete({ where: { id: sub.id } }).catch(() => {});
      }
      failCount++;
    }
  }
  return { success: true, successCount, failCount };
}

export async function sendPushToUser(userId: string, payload: PushPayload): Promise<PushResult> {
  const subscriptions = await prisma.pushSubscription.findMany({ where: { userId } });
  if (subscriptions.length === 0) {
    return { success: false, error: "No active push subscriptions found for this user" };
  }
  return deliver(subscriptions, payload);
}

export async function broadcastPush(payload: PushPayload): Promise<PushResult> {
  const subscriptions = await prisma.pushSubscription.findMany();
  if (subscriptions.length === 0) {
    return { success: false, error: "No active subscriptions in the database" };
  }
  return deliver(subscriptions, payload);
}
