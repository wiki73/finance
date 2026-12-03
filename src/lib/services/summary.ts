import type { ResolvedExpenseFilter } from "@/lib/filters";
import { prisma } from "@/lib/prisma";
import { buildExpenseWhere } from "@/lib/services/expenses";
import type { SummaryDTO } from "@/types";

export async function getSummary(
  filter: ResolvedExpenseFilter,
): Promise<SummaryDTO> {
  const where = buildExpenseWhere(filter);

  const [grouped, categories] = await Promise.all([
    prisma.expense.groupBy({
      by: ["categoryId"],
      where,
      _sum: { amount: true },
      _count: { _all: true },
    }),
    prisma.category.findMany({
      select: { id: true, name: true, color: true, icon: true },
    }),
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
    period: filter.period,
  };
}
