"use server";

import { prisma } from "@/lib/prisma";
import bcrypt from "bcryptjs";
import { registerUserSchema } from "@/lib/validations/auth";

export async function registerUser(data: {
  email: string;
  name?: string;
  password?: string;
}) {
  const parsed = registerUserSchema.safeParse(data);
  if (!parsed.success) {
    throw new Error(parsed.error.issues[0].message);
  }
  const { email, name, password } = parsed.data;

  const existingUser = await prisma.user.findFirst({
    where: { email: { equals: email, mode: "insensitive" } },
    select: { id: true },
  });

  if (existingUser) {
    throw new Error("Email sudah terdaftar. Silakan login.");
  }

  const hashedPassword = await bcrypt.hash(password, 10);

  const user = await prisma.user.create({
    data: {
      email:       email,
      name:        name || null,
      password:    hashedPassword,
      role:        "user",
      allergies:   [],
      preferences: [],
    },
  });

  return { id: user.id, email: user.email, name: user.name };
}
