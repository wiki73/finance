import assert from "node:assert/strict";
import test from "node:test";

import {
  parseBeelineReceipt,
  parseFallbackReceipt,
  parseReceiptEmail,
  type IncomingReceiptEmail,
} from "../src/lib/receipts/parser";
import {
  getAccountingStartDate,
  getReceiptSenders,
} from "../src/lib/receipts/config";
import { toDateOnlyString } from "../src/lib/dates";

const SAMPLE_HTML = `
<html>
  <body>
    <p>ООО "АГРОТОРГ"</p>
    <table>
      <tr><td>Место расчетов:</td><td>L559 6261-Пятерочка</td></tr>
      <tr><td>Дата</td><td>Время</td><td>02.12.2026</td><td>19:02</td></tr>
      <tr><td>Наименование</td><td>Цена * Кол</td><td>Стоимость</td></tr>
      <tr><td>Молоко 3,2% 1 л</td><td>89.99 * 2 шт.</td><td>= 179.98</td></tr>
      <tr><td>Хлеб Бородинский</td><td>59.99 * 1 шт.</td><td>= 59.99</td></tr>
      <tr><td>Яблоки Голден 1 кг</td><td>157.99 * 1 шт.</td><td>= 157.99</td></tr>
      <tr><td>Итог</td><td>397.96</td></tr>
      <tr><td>ФН</td><td>1234567890123456</td></tr>
      <tr><td>ФД</td><td>98765</td></tr>
      <tr><td>ФПД</td><td>1234567890</td></tr>
    </table>
  </body>
</html>`;

const SAMPLE_TEXT = `ООО "АГРОТОРГ"
Место расчетов: L559 6261-Пятерочка
Дата | Время | 02.12.2026 | 19:02
Наименование | Цена * Кол | Стоимость
Молоко 3,2% 1 л 89.99 * 2 шт. = 179.98
Хлеб Бородинский 59.99 * 1 шт. = 59.99
Яблоки Голден 1 кг 157.99 * 1 шт. = 157.99
Итог | 397.96
ФН 1234567890123456
ФД 98765
ФПД 1234567890`;

function makeEmail(overrides: Partial<IncomingReceiptEmail> = {}): IncomingReceiptEmail {
  return {
    externalMessageId: "<beeline-receipt@example.test>",
    senderEmail: "ofdreceipt@beeline.ru",
    subject: 'Чек на 397.96 ₽ от 02.12.2026, ООО "АГРОТОРГ"',
    text: SAMPLE_TEXT,
    html: SAMPLE_HTML,
    receivedAt: new Date("2026-12-02T17:00:00.000Z"),
    ...overrides,
  };
}

test("parses the Beeline OFD receipt template", () => {
  const result = parseBeelineReceipt(makeEmail(), "Europe/Moscow");

  assert.equal(result.ok, true);
  if (!result.ok) return;

  assert.equal(result.receipt.merchant, "Пятёрочка");
  assert.equal(result.receipt.legalName, "АГРОТОРГ");
  assert.equal(result.receipt.categoryHint, "Продукты");
  assert.equal(result.receipt.total, 39796);
  assert.equal(result.receipt.spentAt.toISOString(), "2026-12-02T16:02:00.000Z");
  assert.deepEqual(result.receipt.fiscal, {
    fn: "1234567890123456",
    fd: "98765",
    fpd: "1234567890",
  });
  assert.equal(result.receipt.items.length, 3);
  assert.deepEqual(result.receipt.items[0], {
    name: "Молоко 3,2% 1 л",
    quantity: "2",
    price: 8999,
    total: 17998,
  });
  assert.match(result.receipt.rawText, /Итог \| 397\.96/);
});

test("reads the total from the receipt body when the subject has no amount", () => {
  const result = parseBeelineReceipt(
    makeEmail({
      subject: 'Чек от 02.12.2026, ООО "АГРОТОРГ"',
      externalMessageId: "<body-total@example.test>",
    }),
    "Europe/Moscow",
  );

  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.receipt.total, 39796);
});

test("parses a receipt when only the HTML part is available", () => {
  const result = parseBeelineReceipt(
    makeEmail({ text: null, externalMessageId: "<html-only@example.test>" }),
    "Europe/Moscow",
  );

  assert.equal(result.ok, true);
  if (!result.ok) return;

  assert.equal(result.receipt.merchant, "Пятёрочка");
  assert.equal(result.receipt.total, 39796);
  assert.equal(result.receipt.items.length, 3);
  assert.equal(result.receipt.items[2].name, "Яблоки Голден 1 кг");
});

test("returns FAILED when Beeline receipt data cannot be recognized", () => {
  const result = parseBeelineReceipt(
    makeEmail({
      subject: "Неизвестное письмо",
      text: "Короткий текст без данных чека",
      html: "<p>Короткий текст без данных чека</p>",
    }),
    "Europe/Moscow",
  );

  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.equal(result.status, "FAILED");
  assert.match(result.reason, /магазин|дату|позиции|сумму/i);
  assert.equal(result.rawText, "Короткий текст без данных чека");
});

test("keeps unsupported OFD emails in PENDING with their raw text", () => {
  const result = parseFallbackReceipt(
    makeEmail({
      senderEmail: "echeck@1-ofd.ru",
      subject: "Электронный чек",
      text: "Электронный чек\nООО Ромашка\nСумма 120.00\nСпасибо за покупку",
      html: "<p>Электронный чек</p>",
      externalMessageId: "<other-ofd@example.test>",
    }),
    "Europe/Moscow",
  );

  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.equal(result.status, "PENDING");
  assert.match(result.reason, /не поддерживается/i);
  assert.match(result.rawText, /Ромашка/);
});

test("marks an empty unsupported email as FAILED", () => {
  const result = parseReceiptEmail(
    makeEmail({
      senderEmail: "noreply@ofd.ru",
      subject: "",
      text: "",
      html: null,
      externalMessageId: "<empty@example.test>",
    }),
    "Europe/Moscow",
  );

  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.equal(result.status, "FAILED");
  assert.equal(result.rawText, "");
});

test("clamps the accounting start to 1 December 2026", () => {
  const previous = process.env.RECEIPT_SYNC_SINCE;

  try {
    process.env.RECEIPT_SYNC_SINCE = "2025-01-01";
    assert.equal(toDateOnlyString(getAccountingStartDate()), "2026-12-01");

    process.env.RECEIPT_SYNC_SINCE = "2027-01-10";
    assert.equal(toDateOnlyString(getAccountingStartDate()), "2027-01-10");

    process.env.RECEIPT_SYNC_SINCE = "not-a-date";
    assert.equal(toDateOnlyString(getAccountingStartDate()), "2026-12-01");
  } finally {
    if (previous === undefined) delete process.env.RECEIPT_SYNC_SINCE;
    else process.env.RECEIPT_SYNC_SINCE = previous;
  }
});

test("normalizes the allowed sender list", () => {
  const previous = process.env.RECEIPT_SENDERS;

  try {
    process.env.RECEIPT_SENDERS =
      " OFDRECEIPT@BEELINE.RU, echeck@1-ofd.ru,invalid-value,ofdreceipt@beeline.ru ";
    assert.deepEqual(getReceiptSenders(), [
      "ofdreceipt@beeline.ru",
      "echeck@1-ofd.ru",
    ]);
  } finally {
    if (previous === undefined) delete process.env.RECEIPT_SENDERS;
    else process.env.RECEIPT_SENDERS = previous;
  }
});
