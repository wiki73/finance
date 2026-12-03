export const RECEIPT_ACCOUNTING_START_DATE = "2026-12-01";

export const DEFAULT_RECEIPT_SENDERS = [
  "ofdreceipt@beeline.ru",
  "echeck@1-ofd.ru",
  "noreply@ofd.ru",
] as const;

export const BEELINE_RECEIPT_SENDER = "ofdreceipt@beeline.ru";
export const DEFAULT_IMAP_HOST = "imap.gmail.com";
export const DEFAULT_IMAP_PORT = 993;
export const DEFAULT_IMAP_MAILBOX = "INBOX";
export const RECEIPT_CATEGORY_NAMES = {
  groceries: "Продукты",
  cafes: "Кафе и рестораны",
  transport: "Транспорт",
  home: "Дом и быт",
  subscriptions: "Подписки",
  other: "Разное",
} as const;
