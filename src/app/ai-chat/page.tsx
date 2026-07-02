import { getAIChatContextAction } from "@/app/actions/meal-actions";
import { getUserPremiumStatus, getUserPremiumPricing } from "@/app/actions/user-premium-actions";
import AIChatPage from "@/components/ai/AIChatPage";
import PremiumGate from "@/components/premium/PremiumGate";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "MealIt AI - Chat Asisten Nutrisi",
  description: "Tanya MealIt AI soal meal plan, nutrisi, budget, dan rekomendasi menu sehat.",
};

export default async function AIChatRoute() {
  const premiumStatus = await getUserPremiumStatus();
  
  if (!premiumStatus.isPremium) {
    const pricing = await getUserPremiumPricing();
    return (
      <div className="flex flex-col min-h-screen bg-background">
        <header className="p-4 flex items-center gap-4 sticky top-0 bg-background/80 backdrop-blur-md z-10 border-b border-border/50">
          <Link href="/dashboard" className="p-2 -ml-2 text-primary hover:bg-muted rounded-xl transition-all">
            <ArrowLeft size={24} />
          </Link>
          <h1 className="text-lg font-bold">AI Chat</h1>
        </header>
        <main className="flex-1 p-6 flex flex-col justify-center">
          <PremiumGate 
            featureName="AI Chat Asisten Nutrisi" 
            price={pricing.price}
            description="Tanyakan apa saja kepada AI asisten nutrisi kami mulai dari rekomendasi makanan, resep sehat, hingga perhitungan kalori personal."
          />
        </main>
      </div>
    );
  }

  const result = await getAIChatContextAction();
  const context = result.success ? result.data ?? null : null;

  return <AIChatPage context={context} />;
}
