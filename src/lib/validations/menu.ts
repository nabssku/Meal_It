import { z } from "zod";

/**
 * Skema validasi input untuk endpoint Menu (REST CRUD).
 * Dipakai oleh:
 * - GET    /api/menus      (query)
 * - POST   /api/menus      (body)
 * - PATCH  /api/menus/[id] (body)
 */

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Maksimal ${max} karakter.`)
    .nullable()
    .optional();

/** Hanya http(s) atau path internal; menolak javascript:, data:, dan //host. */
export function isSafeUrl(value: string) {
  if (/^\/(?![/\\])/.test(value)) return true;
  try {
    return ["http:", "https:"].includes(new URL(value).protocol);
  } catch {
    return false;
  }
}

const nonNegativeInt = (label: string) =>
  z.coerce
    .number()
    .int(`${label} harus berupa bilangan bulat.`)
    .min(0, `${label} tidak boleh negatif.`);

const menuFields = {
  name: z
    .string()
    .trim()
    .min(1, "Nama menu wajib diisi.")
    .max(120, "Nama menu maksimal 120 karakter."),
  description: optionalText(1000),
  price: nonNegativeInt("Harga"),
  calories: nonNegativeInt("Kalori"),
  protein: nonNegativeInt("Protein"),
  fat: nonNegativeInt("Lemak").nullable().optional(),
  carbs: nonNegativeInt("Karbohidrat").nullable().optional(),
  image: optionalText(500).refine((v) => !v || isSafeUrl(v), "URL gambar tidak valid."),
  tags: z
    .array(z.string().trim().min(1, "Tag tidak boleh kosong.").max(40))
    .max(20, "Maksimal 20 tag."),
  isAvailable: z.boolean(),
  stock: nonNegativeInt("Stok").nullable().optional(),
  category: optionalText(50),
};

export const menuCreateSchema = z.object({
  ...menuFields,
  tags: menuFields.tags.optional().default([]),
  isAvailable: menuFields.isAvailable.optional().default(true),
  // Hanya dipakai oleh admin; vendor diambil dari session user yang login.
  vendorId: z.string().trim().min(1, "vendorId tidak boleh kosong.").optional(),
});

export const menuUpdateSchema = z.object(menuFields).partial();

export const menuQuerySchema = z.object({
  vendorId: z.string().trim().min(1, "vendorId tidak boleh kosong.").optional(),
  category: z.string().trim().min(1, "category tidak boleh kosong.").optional(),
  search: z.string().trim().min(1, "search tidak boleh kosong.").max(100).optional(),
  available: z.enum(["true", "false"]).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
});

/** Mengubah daftar issue Zod menjadi format yang ringkas untuk response API. */
export function formatZodIssues(error: z.ZodError) {
  return error.issues.map((issue) => ({
    field: issue.path.join(".") || "(root)",
    message: issue.message,
  }));
}
