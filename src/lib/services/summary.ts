import type { ResolvedExpenseFilter } from "@/lib/filters";
import { prisma } from "@/lib/prisma";
import { buildExpenseWhere } from "@/lib/services/expenses";
import type { SummaryDTO } from "@/types";

export async function getSummary(
  ownerId: string,
  filter: ResolvedExpenseFilter,
): Promise<SummaryDTO> {
  const expenseWhere = buildExpenseWhere(ownerId, { ...filter, type: "EXPENSE" });
  const incomeWhere = buildExpenseWhere(ownerId, { ...filter, type: "INCOME" });

  const [grouped, expenseTotals, incomeTotals] = await Promise.all([
    prisma.expense.groupBy({
      by: ["categoryId"],
      where: expenseWhere,
      _sum: { amount: true },
      _count: { _all: true },
    }),
    prisma.expense.aggregate({
      where: expenseWhere,
      _sum: { amount: true },
      _count: { _all: true },
    }),
    prisma.expense.aggregate({
      where: incomeWhere,
      _sum: { amount: true },
      _count: { _all: true },
    }),
  ]);

  const categories = await prisma.category.findMany({
    where: { ownerId, parentId: null },
    select: { id: true, name: true, color: true, icon: true },
  });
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

  const total = expenseTotals._sum.amount ?? 0;
  const income = incomeTotals._sum.amount ?? 0;

  return {
    total,
    income,
    balance: income - total,
    expenseCount: expenseTotals._count._all,
    incomeCount: incomeTotals._count._all,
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
