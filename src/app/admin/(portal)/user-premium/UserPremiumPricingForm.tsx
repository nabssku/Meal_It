"use client";

import React, { useState, useTransition } from "react";
import { Save, Plus, Trash2, Loader2, Check } from "lucide-react";
import { updateUserPremiumPricing } from "@/app/actions/admin-actions";

interface Pricing {
  id: string;
  name: string;
  price: number;
  description: string | null;
  durationDays: number;
  benefits: string[];
}

export default function UserPremiumPricingForm({
  initialPricing,
  adminUserId,
}: {
  initialPricing: Pricing;
  adminUserId: string;
}) {
  const [isPending, startTransition] = useTransition();
  const [success, setSuccess] = useState(false);
  const [name, setName] = useState(initialPricing.name);
  const [price, setPrice] = useState(initialPricing.price);
  const [description, setDescription] = useState(initialPricing.description || "");
  const [durationDays, setDurationDays] = useState(initialPricing.durationDays);
  const [benefits, setBenefits] = useState<string[]>(initialPricing.benefits);
  const [newBenefit, setNewBenefit] = useState("");

  const handleSave = () => {
    setSuccess(false);
    startTransition(async () => {
      await updateUserPremiumPricing({
        id: initialPricing.id,
        name,
        price,
        description,
        durationDays,
        benefits,
        adminUserId,
      });
      setSuccess(true);
      setTimeout(() => setSuccess(false), 3000);
    });
  };

  const addBenefit = () => {
    if (newBenefit.trim()) {
      setBenefits((prev) => [...prev, newBenefit.trim()]);
      setNewBenefit("");
    }
  };

  const removeBenefit = (idx: number) => {
    setBenefits((prev) => prev.filter((_, i) => i !== idx));
  };

  return (
    <div className="space-y-6">
      {/* Pricing Fields */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="space-y-2">
          <label className="text-xs font-bold text-[#707973] uppercase tracking-wider">
            Nama Paket
          </label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full px-4 py-3 rounded-xl border border-[#E1E3E4] text-sm font-semibold text-[#191C1D] focus:outline-none focus:ring-2 focus:ring-[#0F5238]/20 focus:border-[#0F5238]"
          />
        </div>

        <div className="space-y-2">
          <label className="text-xs font-bold text-[#707973] uppercase tracking-wider">
            Harga (Rupiah)
          </label>
          <div className="relative">
            <span className="absolute left-4 top-1/2 -translate-y-1/2 text-sm font-bold text-[#707973]">
              Rp
            </span>
            <input
              type="number"
              value={price}
              onChange={(e) => setPrice(parseInt(e.target.value) || 0)}
              className="w-full pl-10 pr-4 py-3 rounded-xl border border-[#E1E3E4] text-sm font-semibold text-[#191C1D] focus:outline-none focus:ring-2 focus:ring-[#0F5238]/20 focus:border-[#0F5238]"
            />
          </div>
        </div>

        <div className="space-y-2">
          <label className="text-xs font-bold text-[#707973] uppercase tracking-wider">
            Durasi (Hari)
          </label>
          <input
            type="number"
            value={durationDays}
            onChange={(e) => setDurationDays(parseInt(e.target.value) || 30)}
            className="w-full px-4 py-3 rounded-xl border border-[#E1E3E4] text-sm font-semibold text-[#191C1D] focus:outline-none focus:ring-2 focus:ring-[#0F5238]/20 focus:border-[#0F5238]"
          />
        </div>

        <div className="space-y-2 md:col-span-2">
          <label className="text-xs font-bold text-[#707973] uppercase tracking-wider">
            Deskripsi Paket
          </label>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={3}
            className="w-full px-4 py-3 rounded-xl border border-[#E1E3E4] text-sm font-semibold text-[#191C1D] focus:outline-none focus:ring-2 focus:ring-[#0F5238]/20 focus:border-[#0F5238] resize-none"
          />
        </div>
      </div>

      {/* Benefits Manager */}
      <div className="space-y-3">
        <label className="text-xs font-bold text-[#707973] uppercase tracking-wider">
          Daftar Benefit
        </label>
        <div className="space-y-2">
          {benefits.map((b, idx) => (
            <div
              key={idx}
              className="flex items-center gap-3 p-3 bg-[#F8F9FA] rounded-xl border border-[#E1E3E4]"
            >
              <Check size={14} className="text-[#0F5238] flex-shrink-0" strokeWidth={3} />
              <span className="flex-1 text-sm font-medium text-[#191C1D]">{b}</span>
              <button
                onClick={() => removeBenefit(idx)}
                className="p-1 rounded-lg text-red-400 hover:bg-red-50 hover:text-red-600 transition-colors"
              >
                <Trash2 size={14} />
              </button>
            </div>
          ))}
        </div>

        {/* Add new benefit */}
        <div className="flex gap-2">
          <input
            type="text"
            value={newBenefit}
            onChange={(e) => setNewBenefit(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && addBenefit()}
            placeholder="Tambah benefit baru..."
            className="flex-1 px-4 py-2.5 rounded-xl border border-[#E1E3E4] text-sm font-medium text-[#191C1D] focus:outline-none focus:ring-2 focus:ring-[#0F5238]/20 focus:border-[#0F5238]"
          />
          <button
            onClick={addBenefit}
            className="px-4 py-2.5 rounded-xl bg-[#0F5238] text-white font-bold text-sm flex items-center gap-1.5 hover:bg-[#0a3d2a] transition-colors"
          >
            <Plus size={14} />
            Tambah
          </button>
        </div>
      </div>

      {/* Preview */}
      <div className="p-5 bg-gradient-to-br from-amber-50 to-orange-50 border border-amber-200 rounded-2xl">
        <p className="text-xs font-bold text-amber-700 uppercase tracking-wider mb-3">
          Preview Paket
        </p>
        <div className="flex items-center justify-between">
          <div>
            <p className="font-bold text-[#191C1D]">{name}</p>
            <p className="text-sm text-[#707973]">{description}</p>
          </div>
          <div className="text-right">
            <p className="text-xl font-black text-amber-600">
              Rp {price.toLocaleString("id-ID")}
            </p>
            <p className="text-xs text-[#707973]">/{durationDays} hari</p>
          </div>
        </div>
      </div>

      {/* Save Button */}
      <button
        onClick={handleSave}
        disabled={isPending}
        className={`w-full py-3.5 rounded-2xl font-bold text-sm flex items-center justify-center gap-2 transition-all ${
          success
            ? "bg-green-500 text-white"
            : "bg-[#0F5238] text-white hover:bg-[#0a3d2a]"
        } disabled:opacity-60`}
      >
        {isPending ? (
          <>
            <Loader2 size={16} className="animate-spin" />
            Menyimpan...
          </>
        ) : success ? (
          <>
            <Check size={16} strokeWidth={3} />
            Tersimpan!
          </>
        ) : (
          <>
            <Save size={16} />
            Simpan Perubahan
          </>
        )}
      </button>
    </div>
  );
}
