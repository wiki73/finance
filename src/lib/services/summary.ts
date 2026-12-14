import type { ResolvedExpenseFilter } from "@/lib/filters";
import { prisma } from "@/lib/prisma";
import { buildExpenseWhere } from "@/lib/services/expenses";
import { listFoodGroups } from "@/lib/services/categories";
import type { FoodSummaryDTO, SummaryDTO } from "@/types";

export async function getSummary(
  filter: ResolvedExpenseFilter,
): Promise<SummaryDTO> {
  const where = buildExpenseWhere(filter);

  const [grouped, categories, itemGroups, foodGroups] = await Promise.all([
    prisma.expense.groupBy({
      by: ["categoryId"],
      where,
      _sum: { amount: true },
      _count: { _all: true },
    }),
    prisma.category.findMany({
      select: { id: true, name: true, color: true, icon: true },
    }),
    prisma.receiptItem.groupBy({
      by: ["foodGroupId"],
      where: {
        foodGroupId: { not: null },
        receipt: { expense: where },
      },
      _sum: { total: true },
      _count: { _all: true },
    }),
    listFoodGroups(),
  ]);

  const categoryMap = new Map(categories.map((category) => [category.id, category]));
  const totals = grouped
    .flatMap((group) => {
      const category = categoryMap.get(group.categoryId);
      if (!category) return [];
      return [
        {
          category,
          total: group._sum.amount ?? 0,
          count: group._count._all,
        },
      ];
    })
    .sort((a, b) => b.total - a.total);

  const total = totals.reduce((sum, item) => sum + item.total, 0);
  const expenseCount = totals.reduce((sum, item) => sum + item.count, 0);

  const foodGroupMap = new Map(foodGroups.map((group) => [group.id, group]));
  const foodRows = itemGroups
    .flatMap((group) => {
      if (!group.foodGroupId) return [];
      const category = foodGroupMap.get(group.foodGroupId);
      if (!category) return [];
      return [
        {
          group: category,
          total: group._sum.total ?? 0,
          count: group._count._all,
        },
      ];
    })
    .sort((a, b) => b.total - a.total);

  const foodTotal = foodRows.reduce((sum, item) => sum + item.total, 0);
  const foodItemCount = foodRows.reduce((sum, item) => sum + item.count, 0);

  const food: FoodSummaryDTO = {
    total: foodTotal,
    itemCount: foodItemCount,
    byGroup: foodRows.map((item) => ({
      group: item.group,
      total: item.total,
      count: item.count,
      share: foodTotal === 0 ? 0 : Math.round((item.total / foodTotal) * 100),
    })),
  };

  return {
    total,
    expenseCount,
    currency: "RUB",
    byCategory: totals.map((item) => ({
      category: item.category,
      total: item.total,
      count: item.count,
      share: total === 0 ? 0 : Math.round((item.total / total) * 100),
    })),
    food,
    period: filter.period,
  };
}
