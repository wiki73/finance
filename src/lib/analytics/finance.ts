import {
  getZonedDateOnly,
  toDateOnlyString,
  toMonthKey,
  type DateOnly,
} from "@/lib/dates";
import { formatMonthLabel } from "@/lib/format";
import type { FinanceChartPointDTO } from "@/types";

export type AnalyticsTransaction = {
  amount: number;
  type: "EXPENSE" | "INCOME";
  spentAt: Date;
};

function formatDayShort(date: DateOnly): string {
  const value = new Date(Date.UTC(date.year, date.month - 1, date.day, 12));
  return new Intl.DateTimeFormat("ru-RU", {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
  })
    .format(value)
    .replace(".", "");
}

export function buildDailyFinanceSeries(
  transactions: AnalyticsTransaction[],
  fromDate: DateOnly,
  toDate: DateOnly,
  timeZone: string,
): FinanceChartPointDTO[] {
  const map = new Map<string, FinanceChartPointDTO>();
  let current = fromDate;

  for (let guard = 0; guard < 3660; guard += 1) {
    const key = toDateOnlyString(current);
    map.set(key, {
      key,
      label: formatDayShort(current),
      expense: 0,
      income: 0,
    });
    if (key >= toDateOnlyString(toDate)) break;
    const next = new Date(
      Date.UTC(current.year, current.month - 1, current.day + 1),
    );
    current = {
      year: next.getUTCFullYear(),
      month: next.getUTCMonth() + 1,
      day: next.getUTCDate(),
    };
  }

  for (const transaction of transactions) {
    const day = getZonedDateOnly(transaction.spentAt, timeZone);
    const point = map.get(toDateOnlyString(day));
    if (!point) continue;
    if (transaction.type === "INCOME") point.income += transaction.amount;
    else point.expense += transaction.amount;
  }

  return Array.from(map.values());
}

export function buildMonthlyFinanceSeries(
  transactions: AnalyticsTransaction[],
  months: Array<{ year: number; month: number }>,
  timeZone: string,
): FinanceChartPointDTO[] {
  const points = months.map(({ year, month }) => {
    const key = `${year.toString().padStart(4, "0")}-${month
      .toString()
      .padStart(2, "0")}`;
    return {
      key,
      label: formatMonthLabel(`${key}-15`, timeZone),
      expense: 0,
      income: 0,
    };
  });
  const map = new Map(points.map((point) => [point.key, point]));

  for (const transaction of transactions) {
    const day = getZonedDateOnly(transaction.spentAt, timeZone);
    const point = map.get(toMonthKey(day));
    if (!point) continue;
    if (transaction.type === "INCOME") point.income += transaction.amount;
    else point.expense += transaction.amount;
  }

  return points;
}

export function calculateAverageDaily(
  total: number,
  fromDate: DateOnly,
  toDate: DateOnly,
  today: DateOnly,
): number {
  const effectiveEnd = toDateOnlyString(toDate) > toDateOnlyString(today) ? today : toDate;
  const start = Date.UTC(fromDate.year, fromDate.month - 1, fromDate.day);
  const end = Date.UTC(effectiveEnd.year, effectiveEnd.month - 1, effectiveEnd.day);
  const days = Math.max(1, Math.round((end - start) / 86_400_000) + 1);
  return Math.round(total / days);
}

export function calculateMonthDelta(current: number, previous: number): {
  delta: number;
  percent: number | null;
} {
  const delta = current - previous;
  if (previous === 0) {
    return { delta, percent: current === 0 ? 0 : null };
  }
  return {
    delta,
    percent: Math.round(((current - previous) / previous) * 1000) / 10,
  };
}
