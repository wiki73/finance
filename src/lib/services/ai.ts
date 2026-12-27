import { getAiConfig, isAiConfigured } from "@/lib/ai/config";
import { FOOD_CATEGORY_NAME } from "@/lib/categories/constants";
import { prisma } from "@/lib/prisma";
import type { AiOverviewDTO, AiStatus } from "@/types";

export async function getAiOverview(): Promise<AiOverviewDTO> {
  const [grouped, classifiedByAi, foodCategory, pendingFoodItems, lastFailure] =
    await Promise.all([
      prisma.expense.groupBy({
        by: ["aiStatus"],
        where: { origin: "MANUAL" },
        _count: { _all: true },
      }),
      prisma.expense.count({
        where: { origin: "MANUAL", categorySource: "AI" },
      }),
      prisma.category.findUnique({
        where: { name: FOOD_CATEGORY_NAME },
        select: { _count: { select: { children: true } } },
      }),
      prisma.receiptItem.count({
        where: {
          foodGroupId: null,
          foodGroupSource: { not: "USER" },
        },
      }),
      prisma.expense.findFirst({
        where: {
          origin: "MANUAL",
          aiStatus: "FAILED",
          aiLastError: { not: null },
        },
        orderBy: { updatedAt: "desc" },
        select: { aiLastError: true },
      }),
    ]);

  const counts: Record<AiStatus, number> = {
    PENDING: 0,
    PROCESSING: 0,
    DONE: 0,
    FAILED: 0,
  };
  for (const row of grouped) {
    counts[row.aiStatus] = row._count._all;
  }

  return {
    configured: isAiConfigured(),
    model: getAiConfig().model,
    counts,
    classifiedByAi,
    foodGroupCount: foodCategory?._count.children ?? 0,
    pendingFoodItems,
    lastError: lastFailure?.aiLastError ?? null,
  };
}
