import { AppError } from "@/lib/errors";
import { APP_TIMEZONE } from "@/lib/config";
import {
  DEFAULT_IMAP_HOST,
  DEFAULT_IMAP_MAILBOX,
  DEFAULT_IMAP_PORT,
  DEFAULT_RECEIPT_SENDERS,
  DEFAULT_ALLOWED_RECEIPT_MERCHANTS,
  RECEIPT_ACCOUNTING_START_DATE,
} from "@/lib/receipts/constants";
import {
  parseDateOnly,
  startOfZonedDay,
  toDateOnlyString,
  type DateOnly,
} from "@/lib/dates";

export type ReceiptMailConfig = {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
  mailbox: string;
  senders: string[];
  since: DateOnly;
  sinceDate: Date;
};

function readPositiveInt(value: string | undefined, fallback: number): number {
  if (!value) return fallback;
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

export function getAccountingStartDate(): DateOnly {
  const configured = process.env.RECEIPT_SYNC_SINCE?.trim();
  const parsed = configured ? parseDateOnly(configured) : null;
  const minimum = parseDateOnly(RECEIPT_ACCOUNTING_START_DATE);

  if (!minimum) {
    return { year: 2026, month: 12, day: 1 };
  }

  // Older receipts are intentionally excluded: accounting starts in December 2026.
  if (!parsed || toDateOnlyString(parsed) < RECEIPT_ACCOUNTING_START_DATE) {
    return minimum;
  }

  return parsed;
}

export function normalizeMerchantName(value: string): string {
  return value
    .trim()
    .toLocaleLowerCase("ru-RU")
    .replace(/ё/g, "е")
    .replace(/\s+/g, " ");
}

export function getAllowedReceiptMerchants(): string[] {
  const configured = process.env.RECEIPT_ALLOWED_MERCHANTS?.trim();
  const source = configured
    ? configured.split(",")
    : [...DEFAULT_ALLOWED_RECEIPT_MERCHANTS];

  const merchants = Array.from(
    new Set(
      source
        .map((merchant) => merchant.trim())
        .filter((merchant) => merchant.length > 0),
    ),
  );

  return merchants.length > 0
    ? merchants
    : [...DEFAULT_ALLOWED_RECEIPT_MERCHANTS];
}

export function isAllowedReceiptMerchant(
  merchant: string,
  allowedMerchants = getAllowedReceiptMerchants(),
): boolean {
  const normalized = normalizeMerchantName(merchant);
  return allowedMerchants.some(
    (allowed) => normalizeMerchantName(allowed) === normalized,
  );
}

export function getReceiptSenders(): string[] {
  const configured = process.env.RECEIPT_SENDERS?.trim();
  const source = configured
    ? configured.split(",")
    : [...DEFAULT_RECEIPT_SENDERS];

  return Array.from(
    new Set(
      source
        .map((sender) => sender.trim().toLowerCase())
        .filter((sender) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(sender)),
    ),
  );
}

export function getReceiptMailConfig(): ReceiptMailConfig {
  const user = process.env.IMAP_USER?.trim();
  const pass = process.env.IMAP_PASS?.trim();

  if (!user || !pass) {
    throw new AppError(
      503,
      "IMAP_NOT_CONFIGURED",
      "Почта не настроена. Укажите IMAP_USER и IMAP_PASS в .env",
    );
  }

  const senders = getReceiptSenders();
  if (senders.length === 0) {
    throw new AppError(
      503,
      "IMAP_SENDERS_NOT_CONFIGURED",
      "Список разрешённых отправителей RECEIPT_SENDERS пуст",
    );
  }

  const since = getAccountingStartDate();

  return {
    host: process.env.IMAP_HOST?.trim() || DEFAULT_IMAP_HOST,
    port: readPositiveInt(process.env.IMAP_PORT, DEFAULT_IMAP_PORT),
    secure: process.env.IMAP_SECURE !== "false",
    user,
    pass,
    mailbox: process.env.IMAP_MAILBOX?.trim() || DEFAULT_IMAP_MAILBOX,
    senders,
    since,
    sinceDate: startOfZonedDay(since, APP_TIMEZONE),
  };
}
