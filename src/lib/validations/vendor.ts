import { z } from "zod";
import { isSafeUrl } from "@/lib/validations/menu";

const text = (max: number) =>
  z.string().trim().max(max, `Maksimal ${max} karakter.`).nullable().optional();

const url = text(500).refine((v) => !v || isSafeUrl(v), "URL tidak valid.");

/**
 * Field profil yang boleh diubah vendor. Field lain (plan, isVerified,
 * subscriptionStatus, userId, rating) dibuang oleh Zod.
 */
export const vendorProfileSchema = z.object({
  name: z.string().trim().min(1, "Nama toko wajib diisi.").max(120).optional(),
  description: text(2000),
  logo: url,
  banner: url,
  address: text(500),
  city: text(120),
  openingHours: text(200),
  contact: text(120),
  category: text(120),
  isActive: z.boolean().optional(),
  latitude: z.number().min(-90).max(90).nullable().optional(),
  longitude: z.number().min(-180).max(180).nullable().optional(),
  pakasirSlug: text(200),
  pakasirApiKey: text(200),
  deliveryFee: z.number().int().min(0, "Ongkir tidak boleh negatif.").optional(),
  isDeliveryEnabled: z.boolean().optional(),
  deliveryRadius: z.number().min(0).nullable().optional(),
});

export const advertisementSchema = z.object({
  title: z.string().trim().min(1, "Judul iklan wajib diisi.").max(150),
  description: text(1000),
  imageUrl: url,
  targetUrl: url,
});

export const advertisementUpdateSchema = advertisementSchema
  .extend({ isActive: z.boolean() })
  .partial();
