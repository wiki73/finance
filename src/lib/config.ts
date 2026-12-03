const FALLBACK_TIMEZONE = "Europe/Moscow";

function isValidTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat("ru-RU", { timeZone }).format();
    return true;
  } catch {
    return false;
  }
}

export const APP_TIMEZONE = isValidTimeZone(process.env.APP_TIMEZONE ?? "")
  ? (process.env.APP_TIMEZONE as string)
  : FALLBACK_TIMEZONE;

export const DEFAULT_CURRENCY = "RUB";
export const MAX_EXPENSE_AMOUNT = 100_000_000_000; // 1 000 000 000,00 RUB in kopecks
export const MAX_LIST_ITEMS = 200;
