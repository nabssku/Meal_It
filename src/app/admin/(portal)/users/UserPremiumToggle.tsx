"use client";

import React, { useState, useTransition } from "react";
import { Crown, Check, X, Loader2 } from "lucide-react";
import { updateUserPremiumPlan } from "@/app/actions/admin-actions";

interface UserRow {
  id: string;
  name: string | null;
  email: string | null;
  premiumPlan: string;
  premiumStatus: string;
  premiumExpiresAt: Date | null;
}

export default function UserPremiumToggle({ user }: { user: UserRow }) {
  const [isPending, startTransition] = useTransition();
  const [localPlan, setLocalPlan] = useState(user.premiumPlan);

  const handleToggle = () => {
    const newPlan = localPlan === "PREMIUM" ? "FREE" : "PREMIUM";
    startTransition(async () => {
      await updateUserPremiumPlan(user.id, newPlan);
      setLocalPlan(newPlan);
    });
  };

  const isPremium = localPlan === "PREMIUM";

  return (
    <button
      onClick={handleToggle}
      disabled={isPending}
      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold transition-all ${
        isPremium
          ? "bg-amber-100 text-amber-700 hover:bg-amber-200"
          : "bg-gray-100 text-gray-600 hover:bg-gray-200"
      }`}
    >
      {isPending ? (
        <Loader2 size={10} className="animate-spin" />
      ) : isPremium ? (
        <Crown size={10} />
      ) : (
        <X size={10} />
      )}
      {isPremium ? "PREMIUM" : "FREE"}
    </button>
  );
}
