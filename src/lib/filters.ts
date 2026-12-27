import {
  endOfZonedDayExclusive,
  getMonthDates,
  getToday,
  getWeekDates,
  parseDateOnly,
  startOfZonedDay,
  toDateOnlyString,
  type DateOnly,
} from "@/lib/dates";
import { formatDateRangeLabel, formatMonthLabel } from "@/lib/format";
import type { ExpenseQuery } from "@/lib/validations/expense";
import type { PeriodView } from "@/types";

export type ResolvedDateFilter = {
  from: Date | null;
  toExclusive: Date | null;
  fromDate: DateOnly | null;
  toDate: DateOnly | null;
  period: PeriodView;
};

export type ResolvedExpenseFilter = ResolvedDateFilter & {
  categoryId?: string;
  type?: "EXPENSE" | "INCOME";
  q?: string;
};

type DateQuery = {
  from?: string;
  to?: string;
  range?: "all";
};

function presetLabel(
  preset: PeriodView["preset"],
  fromDate: DateOnly,
  toDate: DateOnly,
  timeZone: string,
): string {
  if (preset === "today") return "Сегодня";
  if (preset === "week") return "Эта неделя";
  if (preset === "current-month" || preset === "previous-month") {
    return formatMonthLabel(toDateOnlyString(toDate), timeZone);
  }
  return formatDateRangeLabel(
    toDateOnlyString(fromDate),
    toDateOnlyString(toDate),
    timeZone,
  );
}

export function resolveDateRangeFilter(
  query: DateQuery,
  timeZone: string,
  now = new Date(),
): ResolvedDateFilter {
  if (query.range === "all") {
    return {
      from: null,
      toExclusive: null,
      fromDate: null,
      toDate: null,
      period: {
        from: null,
        to: null,
        allTime: true,
        preset: "all",
        label: "Всё время",
      },
    };
  }

  const currentMonth = getMonthDates(0, timeZone, now);
  const previousMonth = getMonthDates(-1, timeZone, now);
  const today = getToday(timeZone, now);
  const week = getWeekDates(timeZone, now);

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
  const todayString = toDateOnlyString(today);
  const weekStartString = toDateOnlyString(week.start);
  const weekEndString = toDateOnlyString(week.end);
  const currentStart = toDateOnlyString(currentMonth.start);
  const currentEnd = toDateOnlyString(currentMonth.end);
  const previousStart = toDateOnlyString(previousMonth.start);
  const previousEnd = toDateOnlyString(previousMonth.end);

  let preset: PeriodView["preset"] = "custom";
  if (fromString === todayString && toString === todayString) {
    preset = "today";
  } else if (fromString === weekStartString && toString === weekEndString) {
    preset = "week";
  } else if (fromString === currentStart && toString === currentEnd) {
    preset = "current-month";
  } else if (fromString === previousStart && toString === previousEnd) {
    preset = "previous-month";
  }

  return {
    from: startOfZonedDay(fromDate, timeZone),
    toExclusive: endOfZonedDayExclusive(toDate, timeZone),
    fromDate,
    toDate,
    period: {
      from: fromString,
      to: toString,
      allTime: false,
      preset,
      label: presetLabel(preset, fromDate, toDate, timeZone),
    },
  };
}

export function resolveExpenseFilter(
  query: ExpenseQuery,
  timeZone: string,
  now = new Date(),
): ResolvedExpenseFilter {
  return {
    ...resolveDateRangeFilter(query, timeZone, now),
    categoryId: query.categoryId,
    type: query.type,
    q: query.q,
  };
}

export function buildPeriodQuery(period: {
  from: string;
  to: string;
  categoryId?: string;
  type?: string;
  q?: string;
}): string {
  const params = new URLSearchParams();
  params.set("from", period.from);
  params.set("to", period.to);
  if (period.categoryId) params.set("categoryId", period.categoryId);
  if (period.type) params.set("type", period.type);
  if (period.q) params.set("q", period.q);
  return params.toString();
}

export function getPresetPeriods(timeZone: string, now = new Date()) {
  const current = getMonthDates(0, timeZone, now);
  const previous = getMonthDates(-1, timeZone, now);
  const today = getToday(timeZone, now);
  const week = getWeekDates(timeZone, now);

  return {
    today: {
      from: toDateOnlyString(today),
      to: toDateOnlyString(today),
      label: "Сегодня",
    },
    week: {
      from: toDateOnlyString(week.start),
      to: toDateOnlyString(week.end),
      label: "Эта неделя",
    },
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
