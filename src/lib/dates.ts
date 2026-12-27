export type DateOnly = {
  year: number;
  month: number;
  day: number;
};

const DATE_ONLY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

const formatterCache = new Map<string, Intl.DateTimeFormat>();

function getZonedFormatter(timeZone: string): Intl.DateTimeFormat {
  const key = `parts:${timeZone}`;
  let formatter = formatterCache.get(key);

  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    });
    formatterCache.set(key, formatter);
  }

  return formatter;
}

export function parseDateOnly(value: string): DateOnly | null {
  const match = DATE_ONLY_PATTERN.exec(value);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const probe = new Date(Date.UTC(year, month - 1, day));

  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== month - 1 ||
    probe.getUTCDate() !== day
  ) {
    return null;
  }

  return { year, month, day };
}

export function toDateOnlyString(date: DateOnly): string {
  return `${date.year.toString().padStart(4, "0")}-${date.month
    .toString()
    .padStart(2, "0")}-${date.day.toString().padStart(2, "0")}`;
}

export function addDays(date: DateOnly, amount: number): DateOnly {
  const next = new Date(Date.UTC(date.year, date.month - 1, date.day + amount));
  return {
    year: next.getUTCFullYear(),
    month: next.getUTCMonth() + 1,
    day: next.getUTCDate(),
  };
}

export function getZonedDateOnly(date: Date, timeZone: string): DateOnly {
  const parts = getZonedFormatter(timeZone).formatToParts(date);
  const values: Record<string, string> = {};
  for (const part of parts) {
    if (part.type !== "literal") values[part.type] = part.value;
  }

  return {
    year: Number(values.year),
    month: Number(values.month),
    day: Number(values.day),
  };
}

/**
 * Converts a wall-clock date in a specific IANA time zone to the matching UTC instant.
 * Two correction passes are enough for regular times and cover DST offsets.
 */
export function zonedDateTimeToUtc(
  date: DateOnly,
  timeZone: string,
  time: { hour?: number; minute?: number; second?: number; ms?: number } = {},
): Date {
  const hour = time.hour ?? 0;
  const minute = time.minute ?? 0;
  const second = time.second ?? 0;
  const ms = time.ms ?? 0;
  const target = Date.UTC(date.year, date.month - 1, date.day, hour, minute, second, ms);
  let timestamp = target;

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const zoned = getZonedFormatter(timeZone).formatToParts(new Date(timestamp));
    const values: Record<string, string> = {};
    for (const part of zoned) {
      if (part.type !== "literal") values[part.type] = part.value;
    }

    const represented = Date.UTC(
      Number(values.year),
      Number(values.month) - 1,
      Number(values.day),
      Number(values.hour),
      Number(values.minute),
      Number(values.second),
      ms,
    );
    const adjustment = target - represented;

    if (adjustment === 0) break;
    timestamp += adjustment;
  }

  return new Date(timestamp);
}

export function startOfZonedDay(date: DateOnly, timeZone: string): Date {
  return zonedDateTimeToUtc(date, timeZone);
}

export function endOfZonedDayExclusive(date: DateOnly, timeZone: string): Date {
  return startOfZonedDay(addDays(date, 1), timeZone);
}

export function getToday(timeZone: string, now = new Date()): DateOnly {
  return getZonedDateOnly(now, timeZone);
}

export function getMonthDates(
  offsetMonths: number,
  timeZone: string,
  now = new Date(),
): { start: DateOnly; end: DateOnly } {
  const today = getToday(timeZone, now);
  const first = new Date(Date.UTC(today.year, today.month - 1 + offsetMonths, 1));
  const last = new Date(Date.UTC(today.year, today.month + offsetMonths, 0));

  return {
    start: {
      year: first.getUTCFullYear(),
      month: first.getUTCMonth() + 1,
      day: first.getUTCDate(),
    },
    end: {
      year: last.getUTCFullYear(),
      month: last.getUTCMonth() + 1,
      day: last.getUTCDate(),
    },
  };
}

export function toDateFromISOString(value: string): Date {
  return new Date(value);
}

/**
 * Converts a `datetime-local` input value (wall-clock time in `timeZone`) to ISO UTC.
 * Returns null when the input cannot be parsed.
 */
export function dateTimeLocalInTimeZoneToISO(
  value: string,
  timeZone: string,
): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
  if (!match) return null;

  const date: DateOnly = {
    year: Number(match[1]),
    month: Number(match[2]),
    day: Number(match[3]),
  };
  const parsed = parseDateOnly(toDateOnlyString(date));
  if (!parsed) return null;

  const hour = Number(match[4]);
  const minute = Number(match[5]);
  if (hour > 23 || minute > 59) return null;

  return zonedDateTimeToUtc(date, timeZone, { hour, minute }).toISOString();
}

export function getWeekDates(
  timeZone: string,
  now = new Date(),
): { start: DateOnly; end: DateOnly } {
  const today = getToday(timeZone, now);
  const probe = new Date(Date.UTC(today.year, today.month - 1, today.day));
  // Monday = 1, Sunday = 7. getUTCDay() returns 0 for Sunday.
  const dayOfWeek = probe.getUTCDay();
  const offsetFromMonday = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
  const start = addDays(today, -offsetFromMonday);
  return { start, end: addDays(start, 6) };
}

export function countDaysInclusive(from: DateOnly, to: DateOnly): number {
  const start = Date.UTC(from.year, from.month - 1, from.day);
  const end = Date.UTC(to.year, to.month - 1, to.day);
  return Math.max(1, Math.round((end - start) / 86_400_000) + 1);
}

export function enumerateDateOnly(from: DateOnly, to: DateOnly): DateOnly[] {
  const result: DateOnly[] = [];
  let current = from;
  // Defensive cap: analytics never needs more than ten years of daily points.
  for (let guard = 0; guard < 3660; guard += 1) {
    result.push(current);
    if (toDateOnlyString(current) >= toDateOnlyString(to)) break;
    current = addDays(current, 1);
  }
  return result;
}

export function toMonthKey(date: DateOnly): string {
  return `${date.year.toString().padStart(4, "0")}-${date.month
    .toString()
    .padStart(2, "0")}`;
}

export function compareDateOnly(a: DateOnly, b: DateOnly): number {
  return toDateOnlyString(a).localeCompare(toDateOnlyString(b));
}

export function minDateOnly(a: DateOnly, b: DateOnly): DateOnly {
  return compareDateOnly(a, b) <= 0 ? a : b;
}

export function maxDateOnly(a: DateOnly, b: DateOnly): DateOnly {
  return compareDateOnly(a, b) >= 0 ? a : b;
}
