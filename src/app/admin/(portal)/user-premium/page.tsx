import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { Crown, Users, CreditCard, CheckCircle2, Clock } from "lucide-react";
import {
  getUserPremiumPricingAdmin,
  getAdminUsersWithPremium,
  getAdminUserPremiumSubscriptions,
} from "@/app/actions/admin-actions";
import UserPremiumPricingForm from "./UserPremiumPricingForm";

export default async function AdminUserPremiumPage() {
  const session = await auth();
  if (!session?.user) redirect("/admin/login");

  const [pricing, users, subscriptions] = await Promise.all([
    getUserPremiumPricingAdmin(),
    getAdminUsersWithPremium(),
    getAdminUserPremiumSubscriptions(),
  ]);

  const premiumActive = users.filter((u) => u.premiumStatus === "ACTIVE").length;
  const totalRevenue = subscriptions
    .filter((s) => s.paymentStatus === "PAID")
    .reduce((sum, s) => sum + s.amount, 0);

  return (
    <div className="p-6 md:p-8 space-y-8">
      {/* Header */}
      <div>
        <h2 className="text-2xl font-bold text-[#191C1D]">User Premium</h2>
        <p className="text-[#707973] text-sm font-medium mt-1">
          Kelola paket premium pengguna dan lihat history pembayaran
        </p>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          {
            label: "Total User",
            value: users.length,
            icon: Users,
            color: "bg-blue-50 text-blue-600",
          },
          {
            label: "Premium Aktif",
            value: premiumActive,
            icon: Crown,
            color: "bg-amber-50 text-amber-600",
          },
          {
            label: "Transaksi",
            value: subscriptions.length,
            icon: CreditCard,
            color: "bg-purple-50 text-purple-600",
          },
          {
            label: "Total Revenue",
            value: `Rp ${totalRevenue.toLocaleString("id-ID")}`,
            icon: CheckCircle2,
            color: "bg-green-50 text-green-600",
          },
        ].map((stat) => (
          <div key={stat.label} className="bg-white rounded-2xl border border-[#E1E3E4] p-5">
            <div
              className={`w-10 h-10 rounded-xl ${stat.color} flex items-center justify-center mb-3`}
            >
              <stat.icon size={18} />
            </div>
            <p className="text-xl font-bold text-[#191C1D]">{stat.value}</p>
            <p className="text-xs font-semibold text-[#707973] mt-0.5">{stat.label}</p>
          </div>
        ))}
      </div>

      {/* Pricing Editor */}
      <div className="bg-white rounded-3xl border border-[#E1E3E4] shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E1E3E4] flex items-center gap-3">
          <div className="w-8 h-8 rounded-xl bg-amber-50 flex items-center justify-center text-amber-600">
            <Crown size={16} />
          </div>
          <div>
            <h3 className="font-bold text-[#191C1D]">Pengaturan Paket Premium</h3>
            <p className="text-xs text-[#707973]">
              Ubah harga, nama, durasi, dan daftar benefit paket premium
            </p>
          </div>
        </div>
        <div className="p-6">
          <UserPremiumPricingForm
            initialPricing={pricing}
            adminUserId={(session.user as any).id || ""}
          />
        </div>
      </div>

      {/* Subscription History */}
      <div className="bg-white rounded-3xl border border-[#E1E3E4] shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E1E3E4]">
          <h3 className="font-bold text-[#191C1D]">
            Riwayat Transaksi Premium User
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="bg-[#F8F9FA]">
              <tr>
                {["User", "Paket", "Amount", "Status", "Tanggal"].map((h) => (
                  <th
                    key={h}
                    className="px-6 py-3.5 text-left text-xs font-bold text-[#707973] uppercase tracking-wider"
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F3F4F5]">
              {subscriptions.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-6 py-8 text-center text-sm text-[#707973]">
                    Belum ada transaksi
                  </td>
                </tr>
              )}
              {subscriptions.map((sub) => (
                <tr key={sub.id} className="hover:bg-[#F8F9FA] transition-colors">
                  <td className="px-6 py-4">
                    <div>
                      <p className="text-sm font-bold text-[#191C1D]">
                        {sub.user.name || "—"}
                      </p>
                      <p className="text-xs text-[#707973]">{sub.user.email}</p>
                    </div>
                  </td>
                  <td className="px-6 py-4 text-sm font-medium text-[#191C1D]">
                    {sub.planName} · {sub.durationDays}h
                  </td>
                  <td className="px-6 py-4 text-sm font-bold text-[#191C1D]">
                    Rp {sub.amount.toLocaleString("id-ID")}
                  </td>
                  <td className="px-6 py-4">
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold ${
                        sub.paymentStatus === "PAID"
                          ? "bg-green-100 text-green-700"
                          : sub.paymentStatus === "FAILED"
                          ? "bg-red-100 text-red-700"
                          : "bg-amber-100 text-amber-700"
                      }`}
                    >
                      {sub.paymentStatus === "PAID" ? (
                        <CheckCircle2 size={10} />
                      ) : (
                        <Clock size={10} />
                      )}
                      {sub.paymentStatus}
                    </span>
                  </td>
                  <td className="px-6 py-4 text-sm text-[#707973]">
                    {new Date(sub.createdAt).toLocaleDateString("id-ID", {
                      day: "numeric",
                      month: "short",
                      year: "numeric",
                    })}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
