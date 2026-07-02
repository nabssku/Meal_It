"use client";

import React from "react";
import { Crown } from "lucide-react";
import { cn } from "@/lib/utils";

interface PremiumBadgeProps {
  size?: "sm" | "md" | "lg";
  showLabel?: boolean;
  className?: string;
  expiresAt?: Date | null;
}

export default function PremiumBadge({
  size = "md",
  showLabel = true,
  className,
  expiresAt,
}: PremiumBadgeProps) {
  const sizeConfig = {
    sm: { icon: 10, padding: "px-2 py-0.5", text: "text-[9px]", iconWrap: "w-4 h-4" },
    md: { icon: 12, padding: "px-2.5 py-1", text: "text-xs", iconWrap: "w-5 h-5" },
    lg: { icon: 14, padding: "px-3 py-1.5", text: "text-sm", iconWrap: "w-6 h-6" },
  };

  const cfg = sizeConfig[size];

  return (
    <div
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full font-bold bg-gradient-to-r from-amber-400 to-orange-500 text-white shadow-sm shadow-amber-500/30",
        cfg.padding,
        className
      )}
    >
      <Crown size={cfg.icon} className="flex-shrink-0" />
      {showLabel && (
        <span className={cfg.text}>
          PREMIUM
          {expiresAt && (
            <span className="opacity-80 font-medium ml-1">
              · {new Date(expiresAt).toLocaleDateString("id-ID", { day: "numeric", month: "short" })}
            </span>
          )}
        </span>
      )}
    </div>
  );
}
