import { z } from "zod";

const email = z
  .string({ error: "Email wajib diisi." })
  .trim()
  .toLowerCase()
  .max(254, "Email terlalu panjang.")
  .pipe(z.email("Format email tidak valid."));

// bcrypt hanya memproses 72 byte pertama, sisanya diabaikan diam-diam.
const password = z
  .string({ error: "Password wajib diisi." })
  .min(8, "Password harus minimal 8 karakter.")
  .refine((v) => new TextEncoder().encode(v).length <= 72, "Password maksimal 72 byte.")
  .refine(
    (v) => /[a-zA-Z]/.test(v) && /[0-9]/.test(v),
    "Password harus mengandung kombinasi huruf dan angka."
  );

export const emailSchema = email;

export const registerUserSchema = z.object({
  email,
  password,
  name: z.string().trim().max(120, "Nama maksimal 120 karakter.").optional(),
});

export const registerVendorSchema = z.object({
  email,
  password,
  name: z.string().trim().min(1, "Nama wajib diisi.").max(120, "Nama maksimal 120 karakter."),
  vendorName: z
    .string()
    .trim()
    .min(1, "Nama toko wajib diisi.")
    .max(120, "Nama toko maksimal 120 karakter."),
});
