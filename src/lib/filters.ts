import {
  endOfZonedDayExclusive,
  getMonthDates,
  parseDateOnly,
  startOfZonedDay,
  toDateOnlyString,
  type DateOnly,
} from "@/lib/dates";
import { formatDateRangeLabel, formatMonthLabel } from "@/lib/format";
import type { ExpenseQuery } from "@/lib/validations/expense";
import type { PeriodView } from "@/types";

export type ResolvedExpenseFilter = {
  categoryId?: string;
  from: Date | null;
  toExclusive: Date | null;
  period: PeriodView;
};

export function resolveExpenseFilter(
  query: ExpenseQuery,
  timeZone: string,
  now = new Date(),
): ResolvedExpenseFilter {
  const currentMonth = getMonthDates(0, timeZone, now);
  const previousMonth = getMonthDates(-1, timeZone, now);
  const allTime = query.range === "all";

  if (allTime) {
    return {
      categoryId: query.categoryId,
      from: null,
      toExclusive: null,
      period: {
        from: null,
        to: null,
        allTime: true,
        preset: "all",
        label: "Всё время",
      },
    };
  }

  let fromDate: DateOnly;
  let toDate: DateOnly;

  if (query.from && query.to) {
    fromDate = parseDateOnly(query.from) as DateOnly;
    toDate = parseDateOnly(query.to) as DateOnly;
  } else {
    fromDate = currentMonth.start;
    toDate = currentMonth.end;
  }

  const fromString = toDateOnlyString(fromDate);
  const toString = toDateOnlyString(toDate);
  const currentStart = toDateOnlyString(currentMonth.start);
  const currentEnd = toDateOnlyString(currentMonth.end);
  const previousStart = toDateOnlyString(previousMonth.start);
  const previousEnd = toDateOnlyString(previousMonth.end);

  let preset: PeriodView["preset"] = "custom";
  if (fromString === currentStart && toString === currentEnd) {
    preset = "current-month";
  } else if (fromString === previousStart && toString === previousEnd) {
    preset = "previous-month";
  }

  const label =
    preset === "current-month" || preset === "previous-month"
      ? formatMonthLabel(toString, timeZone)
      : formatDateRangeLabel(fromString, toString, timeZone);

  return {
    categoryId: query.categoryId,
    from: startOfZonedDay(fromDate, timeZone),
    toExclusive: endOfZonedDayExclusive(toDate, timeZone),
    period: {
      from: fromString,
      to: toDateOnlyString(toDate),
      allTime: false,
      preset,
      label,
    },
  };
}

export function buildPeriodQuery(period: {
  from: string;
  to: string;
  categoryId?: string;
}): string {
  const params = new URLSearchParams();
  params.set("from", period.from);
  params.set("to", period.to);
  if (period.categoryId) params.set("categoryId", period.categoryId);
  return params.toString();
}

export function getPresetPeriods(timeZone: string, now = new Date()) {
  const current = getMonthDates(0, timeZone, now);
  const previous = getMonthDates(-1, timeZone, now);

  return {
    current: {
      from: toDateOnlyString(current.start),
      to: toDateOnlyString(current.end),
      label: formatMonthLabel(toDateOnlyString(current.end), timeZone),
    },
    previous: {
      from: toDateOnlyString(previous.start),
      to: toDateOnlyString(previous.end),
      label: formatMonthLabel(toDateOnlyString(previous.end), timeZone),
    },
  };
}
