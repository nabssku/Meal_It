import "server-only";
import { prisma } from "@/lib/prisma";

export async function checkAndUpdateMealPlanStatus(mealPlanId: string) {
  try {
    const mealPlan = await prisma.mealPlan.findUnique({
      where: { id: mealPlanId },
      include: { items: true },
    });

    if (!mealPlan) return;

    const allCompleted = mealPlan.items.length > 0 && mealPlan.items.every(
      (item) => item.status === "PICKED_UP" || item.status === "DELIVERED"
    );

    if (allCompleted) {
      await prisma.mealPlan.update({
        where: { id: mealPlanId },
        data: { status: "COMPLETED" },
      });
    } else {
      if (mealPlan.status === "COMPLETED") {
        await prisma.mealPlan.update({
          where: { id: mealPlanId },
          data: { status: "PLANNED" },
        });
      }
    }
  } catch (error) {
    console.error("[MealActions] checkAndUpdateMealPlanStatus error:", error);
  }
}
