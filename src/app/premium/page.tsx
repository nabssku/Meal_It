"use client";

import React, { Suspense, useState, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Crown, Sparkles, Check, Loader2, ArrowLeft,
  Brain, Bell, CalendarDays, Heart, Zap, ShieldCheck,
  ExternalLink,
} from "lucide-react";
import {
  getUserPremiumPricing,
  getUserPremiumStatus,
  createUserPremiumBilling,
  checkUserPremiumPaymentStatus,
  simulateUserPremiumSandbox,
} from "@/app/actions/user-premium-actions";
import { cn } from "@/lib/utils";

const FEATURE_ICONS: Record<string, React.ElementType> = {
  "AI Chat asisten nutrisi": Brain,
  "Meal Planner Mingguan & Bulanan": CalendarDays,
  "Notifikasi pengingat makan": Bell,
  "Kelola preferensi & alergi": Heart,
};

export function PremiumContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const orderId = searchParams.get("order_id");

  const [pricing, setPricing] = useState<any>(null);
  const [premiumStatus, setPremiumStatus] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [paying, setPaying] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [verifyResult, setVerifyResult] = useState<string | null>(null);
  const [simulatingPayment, setSimulatingPayment] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([getUserPremiumPricing(), getUserPremiumStatus()])
      .then(([p, s]) => {
        setPricing(p);
        setPremiumStatus(s);
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  // Auto-verify if returning from BorderPay
  useEffect(() => {
    if (orderId && !verifying && !premiumStatus?.isPremium) {
      handleVerify(orderId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderId]);

  const handleSubscribe = async () => {
    setPaying(true);
    setError(null);
    try {
      const result = await createUserPremiumBilling();
      if (result.success && result.paymentUrl) {
        window.location.href = result.paymentUrl;
      }
    } catch (err: any) {
      setError(err.message || "Gagal membuat transaksi.");
      setPaying(false);
    }
  };

  const handleVerify = async (oid: string) => {
    setVerifying(true);
    try {
      const result = await checkUserPremiumPaymentStatus(oid);
      if (result.success && result.status === "ACTIVE") {
        setVerifyResult("success");
        const s = await getUserPremiumStatus();
        setPremiumStatus(s);
      } else {
        setVerifyResult("pending");
      }
    } catch (err: any) {
      setVerifyResult("error");
    } finally {
      setVerifying(false);
    }
  };

  const handleSimulate = async () => {
    if (!orderId) return;
    setSimulatingPayment(true);
    try {
      const result = await simulateUserPremiumSandbox(orderId);
      if (result.success) {
        setVerifyResult("success");
        const s = await getUserPremiumStatus();
        setPremiumStatus(s);
      } else {
        setError(result.message);
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSimulatingPayment(false);
    }
  };

  if (loading) {
    return (
      <div className="flex flex-col min-h-screen bg-background items-center justify-center gap-3">
        <Loader2 size={32} className="animate-spin text-primary" />
        <p className="text-sm text-muted-foreground font-bold animate-pulse">Memuat paket premium...</p>
      </div>
    );
  }

  // Already premium
  if (premiumStatus?.isPremium) {
    return (
      <div className="flex flex-col min-h-screen bg-background">
        <header className="p-4 flex items-center gap-4 sticky top-0 bg-background/80 backdrop-blur-md z-10 border-b border-border/50">
          <button onClick={() => router.back()} className="p-2 -ml-2 text-primary">
            <ArrowLeft size={24} />
          </button>
          <h1 className="text-lg font-bold">Status Premium</h1>
        </header>

        <main className="flex-1 flex flex-col items-center justify-center p-6 gap-6">
          <div className="bg-gradient-to-br from-amber-400 to-orange-500 w-24 h-24 rounded-3xl flex items-center justify-center shadow-2xl shadow-amber-500/30">
            <Crown size={48} className="text-white" />
          </div>
          <div className="text-center space-y-2">
            <h2 className="text-2xl font-black text-foreground">Kamu Sudah Premium! 🎉</h2>
            <p className="text-sm text-muted-foreground">
              Nikmati semua fitur tanpa batas.
            </p>
            {premiumStatus.expiresAt && (
              <p className="text-xs text-amber-600 font-bold bg-amber-50 px-3 py-1 rounded-full inline-block">
                Aktif hingga{" "}
                {new Date(premiumStatus.expiresAt).toLocaleDateString("id-ID", {
                  day: "numeric", month: "long", year: "numeric",
                })}
              </p>
            )}
          </div>
          <button
            onClick={() => router.push("/dashboard")}
            className="w-full max-w-sm py-4 rounded-2xl bg-primary text-white font-bold flex items-center justify-center gap-2"
          >
            Kembali ke Dashboard
          </button>
        </main>
      </div>
    );
  }

  return (
    <div className="flex flex-col min-h-screen bg-background">
      <header className="p-4 flex items-center gap-4 sticky top-0 bg-background/80 backdrop-blur-md z-10 border-b border-border/50">
        <button onClick={() => router.back()} className="p-2 -ml-2 text-primary">
          <ArrowLeft size={24} />
        </button>
        <h1 className="text-lg font-bold">Upgrade Premium</h1>
      </header>

      <main className="flex-1 p-6 space-y-6 pb-32 max-w-md mx-auto w-full">
        {/* Verify Result Banner */}
        {verifyResult === "success" && (
          <div className="bg-green-50 border border-green-200 text-green-700 rounded-2xl p-4 flex items-center gap-3 animate-in fade-in">
            <ShieldCheck size={20} />
            <div>
              <p className="font-bold text-sm">Pembayaran Berhasil!</p>
              <p className="text-xs mt-0.5">Akun kamu berhasil diupgrade ke PREMIUM.</p>
            </div>
          </div>
        )}

        {verifyResult === "pending" && orderId && (
          <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex items-center gap-3 animate-in fade-in">
            <Loader2 size={18} className="animate-spin text-amber-600 flex-shrink-0" />
            <div>
              <p className="font-bold text-sm text-amber-800">Memproses Pembayaran...</p>
              <p className="text-xs text-amber-700 mt-0.5">Sedang memverifikasi status pembayaran Anda dari BorderPay.</p>
            </div>
          </div>
        )}

        {error && (
          <div className="bg-red-50 border border-red-200 text-red-700 rounded-2xl p-4 text-sm">
            {error}
          </div>
        )}

        {premiumStatus?.isFlagDisabled && (
          <div className="bg-red-50 border border-red-200 text-red-700 rounded-2xl p-4 flex items-center gap-3">
            <Zap size={20} className="text-red-500 flex-shrink-0" />
            <div>
              <p className="font-bold text-sm">Layanan Premium Ditangguhkan</p>
              <p className="text-xs mt-0.5">Fitur premium saat ini sedang dinonaktifkan sementara melalui sistem konfigurasi feature flag.</p>
            </div>
          </div>
        )}

        {/* Hero Card */}
        <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#0F5238] via-[#1a7a50] to-[#0F5238] p-8 text-white shadow-2xl shadow-[#0F5238]/30">
          <div className="absolute -right-8 -top-8 w-40 h-40 bg-white/10 rounded-full blur-3xl" />
          <div className="absolute -left-8 -bottom-8 w-40 h-40 bg-amber-400/20 rounded-full blur-3xl" />

          <div className="relative z-10 flex flex-col items-center text-center gap-5">
            <div className="w-20 h-20 rounded-2xl bg-gradient-to-br from-amber-400 to-orange-500 flex items-center justify-center shadow-lg shadow-amber-500/40">
              <Crown size={36} className="text-white" />
            </div>

            <div>
              <h2 className="text-2xl font-black">{pricing?.name || "Mealit Premium"}</h2>
              <p className="text-white/70 text-sm mt-1">
                {pricing?.description || "Akses semua fitur premium tanpa batas."}
              </p>
            </div>

            <div className="flex items-end gap-1">
              <span className="text-4xl font-black">
                Rp {(pricing?.price || 29000).toLocaleString("id-ID")}
              </span>
              <span className="text-white/60 text-sm mb-1">
                /{pricing?.durationDays || 30} hari
              </span>
            </div>
          </div>
        </div>

        {/* Benefits */}
        <div className="space-y-3">
          <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider ml-1">
            Yang kamu dapatkan
          </p>
          {(pricing?.benefits || [
            "AI Chat asisten nutrisi",
            "Meal Planner Mingguan & Bulanan",
            "Notifikasi pengingat makan",
            "Kelola preferensi & alergi",
          ]).map((benefit: string) => {
            const Icon = FEATURE_ICONS[benefit] || Sparkles;
            return (
              <div
                key={benefit}
                className="flex items-center gap-4 p-4 bg-white rounded-2xl border border-border/50 shadow-sm"
              >
                <div className="p-2.5 bg-amber-50 text-amber-600 rounded-xl flex-shrink-0">
                  <Icon size={20} />
                </div>
                <span className="text-sm font-semibold text-foreground">{benefit}</span>
                <Check size={16} className="ml-auto text-green-500 flex-shrink-0" strokeWidth={3} />
              </div>
            );
          })}
        </div>

        {/* Free vs Premium comparison */}
        <div className="rounded-3xl border border-border/50 bg-white shadow-sm overflow-hidden">
          <div className="px-5 py-3 bg-muted/30 border-b border-border/50">
            <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Perbandingan Paket</p>
          </div>
          <div className="divide-y divide-border/50">
            {[
              { label: "Meal Planner Harian", free: true, premium: true },
              { label: "Meal Planner Mingguan", free: false, premium: true },
              { label: "Meal Planner Bulanan", free: false, premium: true },
              { label: "AI Chat Nutrisi", free: false, premium: true },
              { label: "Notifikasi Pengingat", free: false, premium: true },
              { label: "Preferensi & Alergi", free: false, premium: true },
            ].map((row) => (
              <div key={row.label} className="flex items-center px-5 py-3.5">
                <span className="flex-1 text-sm font-medium text-foreground">{row.label}</span>
                <div className="flex gap-8">
                  <div className="w-12 flex justify-center">
                    {row.free ? (
                      <Check size={16} className="text-green-500" strokeWidth={3} />
                    ) : (
                      <span className="text-muted-foreground/40 text-lg font-black">—</span>
                    )}
                  </div>
                  <div className="w-12 flex justify-center">
                    <Check size={16} className="text-amber-500" strokeWidth={3} />
                  </div>
                </div>
              </div>
            ))}
          </div>
          <div className="flex px-5 py-2 bg-muted/20 border-t border-border/50 text-xs font-bold text-muted-foreground">
            <span className="flex-1" />
            <div className="flex gap-8">
              <span className="w-12 text-center">Free</span>
              <span className="w-12 text-center text-amber-600">Premium</span>
            </div>
          </div>
        </div>

        {/* BorderPay info */}
        <div className="flex items-center gap-3 p-4 bg-blue-50 rounded-2xl border border-blue-100">
          <ExternalLink size={18} className="text-blue-500 flex-shrink-0" />
          <p className="text-xs text-blue-700 font-medium">
            Pembayaran aman melalui <strong>BorderPay</strong> · QRIS & berbagai metode pembayaran tersedia.
          </p>
        </div>
      </main>

      {/* Fixed CTA */}
      <footer className="fixed bottom-0 left-0 right-0 p-4 bg-white/95 backdrop-blur-md border-t border-border/50 z-40">
        {premiumStatus?.isFlagDisabled ? (
          <button
            disabled={true}
            className="w-full max-w-md mx-auto flex items-center justify-center gap-2 py-4 rounded-2xl font-bold bg-gray-200 text-gray-500 cursor-not-allowed"
          >
            Layanan Premium Nonaktif
          </button>
        ) : (
          <button
            onClick={handleSubscribe}
            disabled={paying}
            className={cn(
              "w-full max-w-md mx-auto flex items-center justify-center gap-2 py-4 rounded-2xl font-bold text-white shadow-lg transition-all active:scale-[0.98]",
              paying
                ? "bg-gray-400 cursor-not-allowed"
                : "bg-gradient-to-r from-amber-500 to-orange-500 shadow-amber-500/30"
            )}
          >
            {paying ? (
              <>
                <Loader2 size={20} className="animate-spin" />
                Memproses...
              </>
            ) : (
              <>
                <Crown size={20} />
                Upgrade Sekarang · Rp {(pricing?.price || 29000).toLocaleString("id-ID")}
              </>
            )}
          </button>
        )}
        <p className="text-center text-[10px] text-muted-foreground mt-2">
          Tanpa auto-renewal · Bayar sekali, aktif {pricing?.durationDays || 30} hari
        </p>
      </footer>
    </div>
  );
}

export default function PremiumPage() {
  return (
    <Suspense fallback={
      <div className="flex flex-col min-h-screen bg-background items-center justify-center gap-3">
        <Loader2 size={32} className="animate-spin text-primary" />
        <p className="text-sm text-muted-foreground font-bold animate-pulse">Memuat paket premium...</p>
      </div>
    }>
      <PremiumContent />
    </Suspense>
  );
}
