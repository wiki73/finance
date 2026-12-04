export const RECEIPT_ACCOUNTING_START_DATE = "2026-12-01";

export const BEELINE_RECEIPT_SENDER = "ofdreceipt@beeline.ru";

/// Only Beeline OFD is checked by default while imports are limited to Пятёрочка.
export const DEFAULT_RECEIPT_SENDERS = [BEELINE_RECEIPT_SENDER] as const;

export const DEFAULT_ALLOWED_RECEIPT_MERCHANTS = ["Пятёрочка"] as const;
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
