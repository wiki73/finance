export function formatMoney(amount: number, currency = "RUB"): string {
  const fractionDigits = amount % 100 === 0 ? 0 : 2;
  try {
    return new Intl.NumberFormat("ru-RU", {
      style: "currency",
      currency,
      minimumFractionDigits: fractionDigits,
      maximumFractionDigits: fractionDigits,
    }).format(amount / 100);
  } catch {
    return new Intl.NumberFormat("ru-RU", {
      minimumFractionDigits: fractionDigits,
      maximumFractionDigits: fractionDigits,
    }).format(amount / 100);
  }
}

export function formatDayLabel(isoDate: string, timeZone: string): string {
  const date = new Date(isoDate);
  const today = new Date();
  const formatter = new Intl.DateTimeFormat("ru-RU", {
    timeZone,
    day: "numeric",
    month: "long",
    weekday: "short",
  });
  const dayFormatter = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });

  if (dayFormatter.format(date) === dayFormatter.format(today)) {
    return "Сегодня";
  }

  const label = formatter.format(date).replace(" г.", "");
  return label.charAt(0).toUpperCase() + label.slice(1);
}

export function formatTime(isoDate: string, timeZone: string): string {
  return new Intl.DateTimeFormat("ru-RU", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(isoDate));
}

export function formatDateTime(isoDate: string, timeZone: string): string {
  const date = new Date(isoDate);
  const dateLabel = new Intl.DateTimeFormat("ru-RU", {
    timeZone,
    day: "numeric",
    month: "long",
    year: "numeric",
  })
    .format(date)
    .replace(" г.", "");
  return `${dateLabel}, ${formatTime(isoDate, timeZone)}`;
}

export function formatRelativeImportTime(
  isoDate: string,
  timeZone: string,
): string {
  return new Intl.DateTimeFormat("ru-RU", {
    timeZone,
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  })
    .format(new Date(isoDate))
    .replace(" г.", "");
}

export function formatMonthLabel(dateString: string, _timeZone: string): string {
  const date = new Date(`${dateString.slice(0, 7)}-15T12:00:00Z`);
  const label = new Intl.DateTimeFormat("ru-RU", {
    timeZone: "UTC",
    month: "long",
    year: "numeric",
  }).format(date);
  return label.charAt(0).toUpperCase() + label.slice(1).replace(" г.", "");
}

export function formatDateRangeLabel(
  from: string,
  to: string,
  _timeZone: string,
): string {
  const formatter = new Intl.DateTimeFormat("ru-RU", {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
  });
  const fromLabel = formatter.format(new Date(`${from}T12:00:00Z`)).replace(".", "");
  const toLabel = formatter.format(new Date(`${to}T12:00:00Z`)).replace(".", "");
  const year = new Date(`${to}T12:00:00Z`).getUTCFullYear();

  if (from === to) return `${fromLabel} ${year}`;
  return `${fromLabel} — ${toLabel} ${year}`;
}

export function toDateTimeLocalValue(isoDate: string, timeZone: string): string {
  const date = new Date(isoDate);
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const values: Record<string, string> = {};
  for (const part of parts) {
    if (part.type !== "literal") values[part.type] = part.value;
  }

  return `${values.year}-${values.month}-${values.day}T${values.hour}:${values.minute}`;
}

/** Formats a Date for a datetime-local input using the browser's time zone. */
export function nowAsDateTimeLocalValue(): string {
  const date = new Date();
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

export function formatPercent(value: number, fractionDigits = 1): string {
  return new Intl.NumberFormat("ru-RU", {
    minimumFractionDigits: 0,
    maximumFractionDigits: fractionDigits,
  }).format(value) + "%";
}

export function formatBpsAsPercent(basisPoints: number): string {
  return formatPercent(basisPoints / 100, 2).replace(",00%", "%");
}
