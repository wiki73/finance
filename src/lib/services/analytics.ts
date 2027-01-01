import { Prisma } from "@prisma/client";

import {
  buildDailyFinanceSeries,
  buildMonthlyFinanceSeries,
  calculateAverageDaily,
  calculateMonthDelta,
} from "@/lib/analytics/finance";
import {
  endOfZonedDayExclusive,
  getMonthDates,
  getToday,
  getWeekDates,
  getZonedDateOnly,
  startOfZonedDay,
} from "@/lib/dates";
import { formatMonthLabel } from "@/lib/format";
import type { ResolvedExpenseFilter } from "@/lib/filters";
import { prisma } from "@/lib/prisma";
import { buildExpenseWhere } from "@/lib/services/expenses";
import type {
  FinanceAnalyticsDTO,
  FinanceChartPointDTO,
  FinancePeriodTotalsDTO,
  SummaryCategoryDTO,
  TopExpenseDTO,
} from "@/types";

const categorySelect = {
  id: true,
  name: true,
  color: true,
  icon: true,
} satisfies Prisma.CategorySelect;

async function sumBetween(
  ownerId: string,
  type: "EXPENSE" | "INCOME",
  from: Date,
  toExclusive: Date,
): Promise<number> {
  const result = await prisma.expense.aggregate({
    where: {
      ownerId,
      origin: "MANUAL",
      type,
      spentAt: { gte: from, lt: toExclusive },
    },
    _sum: { amount: true },
  });
  return result._sum.amount ?? 0;
}

function totalsFromTransactions(
  transactions: Array<{ amount: number; type: "EXPENSE" | "INCOME" }>,
): FinancePeriodTotalsDTO {
  let expense = 0;
  let income = 0;
  let expenseCount = 0;
  let incomeCount = 0;

  for (const transaction of transactions) {
    if (transaction.type === "INCOME") {
      income += transaction.amount;
      incomeCount += 1;
    } else {
      expense += transaction.amount;
      expenseCount += 1;
    }
  }

  return {
    expense,
    income,
    balance: income - expense,
    expenseCount,
    incomeCount,
  };
}

export async function getFinanceAnalytics(
  ownerId: string,
  filter: ResolvedExpenseFilter,
  timeZone: string,
  now = new Date(),
): Promise<FinanceAnalyticsDTO> {
  const today = getToday(timeZone, now);
  const week = getWeekDates(timeZone, now);
  const currentMonth = getMonthDates(0, timeZone, now);
  const previousMonth = getMonthDates(-1, timeZone, now);

  const todayFrom = startOfZonedDay(today, timeZone);
  const todayTo = endOfZonedDayExclusive(today, timeZone);
  const weekFrom = startOfZonedDay(week.start, timeZone);
  const weekTo = endOfZonedDayExclusive(week.end, timeZone);
  const currentMonthFrom = startOfZonedDay(currentMonth.start, timeZone);
  const currentMonthTo = endOfZonedDayExclusive(currentMonth.end, timeZone);
  const previousMonthFrom = startOfZonedDay(previousMonth.start, timeZone);
  const previousMonthTo = endOfZonedDayExclusive(previousMonth.end, timeZone);

  const historyStart = getMonthDates(-11, timeZone, now).start;
  const historyFrom = startOfZonedDay(historyStart, timeZone);

  const monthlyWhere: Prisma.ExpenseWhereInput = {
    ownerId,
    origin: "MANUAL",
    spentAt: { gte: historyFrom, lt: currentMonthTo },
    ...(filter.type ? { type: filter.type } : {}),
    ...(filter.categoryId ? { categoryId: filter.categoryId } : {}),
  };

  const [
    todayExpense,
    weekExpense,
    monthExpense,
    monthIncome,
    previousExpense,
    previousIncome,
    selectedTransactions,
    historyTransactions,
  ] = await Promise.all([
    sumBetween(ownerId, "EXPENSE", todayFrom, todayTo),
    sumBetween(ownerId, "EXPENSE", weekFrom, weekTo),
    sumBetween(ownerId, "EXPENSE", currentMonthFrom, currentMonthTo),
    sumBetween(ownerId, "INCOME", currentMonthFrom, currentMonthTo),
    sumBetween(ownerId, "EXPENSE", previousMonthFrom, previousMonthTo),
    sumBetween(ownerId, "INCOME", previousMonthFrom, previousMonthTo),
    prisma.expense.findMany({
      where: buildExpenseWhere(ownerId, filter),
      orderBy: [{ spentAt: "desc" }, { createdAt: "desc" }],
      select: {
        id: true,
        amount: true,
        merchant: true,
        note: true,
        spentAt: true,
        type: true,
        category: { select: categorySelect },
      },
    }),
    prisma.expense.findMany({
      where: monthlyWhere,
      select: { amount: true, type: true, spentAt: true },
      orderBy: { spentAt: "asc" },
    }),
  ]);

  const selected = totalsFromTransactions(selectedTransactions);

  const categoryMap = new Map<string, SummaryCategoryDTO>();
  for (const transaction of selectedTransactions) {
    if (transaction.type !== "EXPENSE") continue;
    const existing = categoryMap.get(transaction.category.id);
    if (existing) {
      existing.total += transaction.amount;
      existing.count += 1;
    } else {
      categoryMap.set(transaction.category.id, {
        category: transaction.category,
        total: transaction.amount,
        count: 1,
        share: 0,
      });
    }
  }

  const byCategory = Array.from(categoryMap.values()).sort(
    (a, b) => b.total - a.total,
  );
  for (const item of byCategory) {
    item.share =
      selected.expense === 0
        ? 0
        : Math.round((item.total / selected.expense) * 100);
  }

  const topExpenses: TopExpenseDTO[] = selectedTransactions
    .filter((transaction) => transaction.type === "EXPENSE")
    .slice()
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 6)
    .map((transaction) => ({
      id: transaction.id,
      amount: transaction.amount,
      merchant: transaction.merchant,
      note: transaction.note,
      spentAt: transaction.spentAt.toISOString(),
      category: transaction.category,
    }));

  let daily: FinanceChartPointDTO[] = [];
  if (!filter.period.allTime && filter.fromDate && filter.toDate) {
    daily = buildDailyFinanceSeries(
      selectedTransactions.map((transaction) => ({
        amount: transaction.amount,
        type: transaction.type,
        spentAt: transaction.spentAt,
      })),
      filter.fromDate,
      filter.toDate,
      timeZone,
    );
  }

  const monthBuckets: Array<{ year: number; month: number }> = [];
  for (let offset = -11; offset <= 0; offset += 1) {
    const month = getMonthDates(offset, timeZone, now).start;
    monthBuckets.push({ year: month.year, month: month.month });
  }
  const monthly = buildMonthlyFinanceSeries(
    historyTransactions,
    monthBuckets,
    timeZone,
  );

  let averageDailyExpense = 0;
  let averageDailyIncome = 0;
  let activeDays = 0;
  let averageFrom = filter.fromDate;
  let averageTo = filter.toDate;

  if (filter.period.allTime) {
    const allTransactions = selectedTransactions;
    if (allTransactions.length > 0) {
      const dates = allTransactions.map((transaction) =>
        getZonedDateOnly(transaction.spentAt, timeZone),
      );
      const sorted = dates.sort((a, b) => {
        const aValue = Date.UTC(a.year, a.month - 1, a.day);
        const bValue = Date.UTC(b.year, b.month - 1, b.day);
        return aValue - bValue;
      });
      averageFrom = sorted[0];
      averageTo = today;
    }
  }

  if (averageFrom && averageTo) {
    const effectiveEnd =
      averageTo.year > today.year ||
      (averageTo.year === today.year && averageTo.month > today.month) ||
      (averageTo.year === today.year &&
        averageTo.month === today.month &&
        averageTo.day > today.day)
        ? today
        : averageTo;
    const startUtc = Date.UTC(averageFrom.year, averageFrom.month - 1, averageFrom.day);
    const endUtc = Date.UTC(effectiveEnd.year, effectiveEnd.month - 1, effectiveEnd.day);
    activeDays = Math.max(1, Math.round((endUtc - startUtc) / 86_400_000) + 1);
    averageDailyExpense = calculateAverageDaily(
      selected.expense,
      averageFrom,
      effectiveEnd,
      today,
    );
    averageDailyIncome = calculateAverageDaily(
      selected.income,
      averageFrom,
      effectiveEnd,
      today,
    );
  }

  const expenseDelta = calculateMonthDelta(monthExpense, previousExpense);

  return {
    period: filter.period,
    todayExpense,
    weekExpense,
    monthExpense,
    monthIncome,
    monthBalance: monthIncome - monthExpense,
    selected,
    comparison: {
      currentExpense: monthExpense,
      previousExpense,
      currentIncome: monthIncome,
      previousIncome,
      deltaExpense: expenseDelta.delta,
      deltaExpensePercent: expenseDelta.percent,
    },
    byCategory,
    daily,
    monthly,
    topExpenses,
    averageDailyExpense,
    averageDailyIncome,
    activeDays,
  };
}

export function currentMonthChartLabel(timeZone: string, now = new Date()): string {
  const month = getMonthDates(0, timeZone, now).end;
  return formatMonthLabel(
    `${month.year.toString().padStart(4, "0")}-${month.month
      .toString()
      .padStart(2, "0")}-15`,
    timeZone,
  );
}
