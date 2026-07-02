"use client";

import React from "react";
import Link from "next/link";
import { Crown, Lock, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";

interface PremiumGateProps {
  featureName: string;
  description?: string;
  children?: React.ReactNode;
  className?: string;
  price?: number;
}

export default function PremiumGate({
  featureName,
  description,
  children,
  className,
  price,
}: PremiumGateProps) {
  return (
    <div className={cn("relative min-h-[400px]", className)}>
      {/* Blurred content behind */}
      {children && (
        <div className="absolute inset-0 overflow-hidden pointer-events-none select-none blur-sm opacity-40">
          {children}
        </div>
      )}

      {/* Overlay */}
      <div className="absolute inset-0 flex flex-col items-center justify-center z-10 px-6">
        <div className="bg-white/95 backdrop-blur-xl rounded-3xl border border-amber-200/80 shadow-2xl shadow-amber-500/10 p-8 flex flex-col items-center text-center gap-5 max-w-sm w-full">
          {/* Icon */}
          <div className="relative">
            <div className="w-20 h-20 rounded-2xl bg-gradient-to-br from-amber-400 to-orange-500 flex items-center justify-center shadow-lg shadow-amber-500/30">
              <Crown size={36} className="text-white" />
            </div>
            <div className="absolute -bottom-2 -right-2 w-8 h-8 rounded-xl bg-[#0F5238] flex items-center justify-center border-2 border-white">
              <Lock size={14} className="text-white" />
            </div>
          </div>

          {/* Text */}
          <div className="space-y-2">
            <h2 className="text-xl font-bold text-foreground">Fitur Premium</h2>
            <p className="text-sm font-semibold text-amber-600 bg-amber-50 px-3 py-1 rounded-full inline-block">
              {featureName}
            </p>
            <p className="text-sm text-muted-foreground leading-relaxed mt-2">
              {description || "Upgrade ke Mealit Premium untuk mengakses fitur ini dan nikmati pengalaman yang lebih baik."}
            </p>
          </div>

          {/* Benefits quick list */}
          <div className="w-full space-y-2">
            {[
              "AI Chat asisten nutrisi",
              "Meal Planner Mingguan & Bulanan",
              "Notifikasi pengingat makan",
              "Kelola preferensi & alergi",
            ].map((benefit) => (
              <div key={benefit} className="flex items-center gap-2 text-sm text-left">
                <div className="w-5 h-5 rounded-full bg-amber-100 flex items-center justify-center flex-shrink-0">
                  <Sparkles size={10} className="text-amber-600" />
                </div>
                <span className="text-muted-foreground font-medium">{benefit}</span>
              </div>
            ))}
          </div>

          {/* CTA */}
          <Link
            href="/premium"
            className="w-full py-4 rounded-2xl bg-gradient-to-r from-amber-500 to-orange-500 text-white font-bold text-sm shadow-lg shadow-amber-500/30 flex items-center justify-center gap-2 hover:from-amber-600 hover:to-orange-600 transition-all active:scale-[0.98]"
          >
            <Crown size={16} />
            Upgrade ke Premium
          </Link>
          <p className="text-[10px] text-muted-foreground">
            Mulai dari Rp {(price ?? 29000).toLocaleString("id-ID")}/bulan
          </p>
        </div>
      </div>
    </div>
  );
}
