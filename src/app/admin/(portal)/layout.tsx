import React from "react";
import { redirectStaleSession, requireAdminPage } from "@/lib/session-guard";
import { prisma } from "@/lib/prisma";
import { AdminLayoutClient } from "./AdminLayoutClient";

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const actor = await requireAdminPage();

  const user = await prisma.user.findUnique({
    where: { id: actor.id },
    select: { name: true, email: true },
  });

  if (!user) redirectStaleSession("/admin/login");

  return (
    <AdminLayoutClient
      userName={user.name || "Administrator"}
      userEmail={user.email || ""}
    >
      {children}
    </AdminLayoutClient>
  );
}
