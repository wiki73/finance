import { load } from "cheerio";

import { APP_TIMEZONE } from "@/lib/config";
import { parseDateOnly, zonedDateTimeToUtc } from "@/lib/dates";
import {
  BEELINE_RECEIPT_SENDER,
  RECEIPT_CATEGORY_NAMES,
} from "@/lib/receipts/constants";

export type IncomingReceiptEmail = {
  externalMessageId: string;
  senderEmail: string;
  subject: string;
  text?: string | null;
  html?: string | null;
  receivedAt: Date;
};

export type ParsedReceiptItem = {
  name: string;
  quantity: string;
  price: number;
  total: number;
};

export type ReceiptFiscalData = {
  fn: string | null;
  fd: string | null;
  fpd: string | null;
};

export type ParsedReceipt = {
  merchant: string;
  legalName: string | null;
  categoryHint: string;
  total: number;
  currency: "RUB";
  spentAt: Date;
  items: ParsedReceiptItem[];
  fiscal: ReceiptFiscalData;
  rawText: string;
};

export type ReceiptParseFailure = {
  ok: false;
  status: "PENDING" | "FAILED";
  reason: string;
  rawText: string;
  fiscal: ReceiptFiscalData;
  items: ParsedReceiptItem[];
  merchant: string | null;
  total: number | null;
  spentAt: Date | null;
};

export type ReceiptParseSuccess = {
  ok: true;
  receipt: ParsedReceipt;
};

export type ReceiptParseResult = ReceiptParseSuccess | ReceiptParseFailure;

type MerchantMatch = {
  merchant: string;
  legalName: string | null;
  categoryHint: string;
};

const BRAND_RULES: Array<{
  pattern: RegExp;
  merchant: string;
  categoryHint: string;
}> = [
  {
    pattern: /пят[её]рочк/i,
    merchant: "Пятёрочка",
    categoryHint: RECEIPT_CATEGORY_NAMES.groceries,
  },
  {
    pattern: /перекр[её]сток/i,
    merchant: "Перекрёсток",
    categoryHint: RECEIPT_CATEGORY_NAMES.groceries,
  },
  {
    pattern: /магнит/i,
    merchant: "Магнит",
    categoryHint: RECEIPT_CATEGORY_NAMES.groceries,
  },
  {
    pattern: /вкусвилл/i,
    merchant: "ВкусВилл",
    categoryHint: RECEIPT_CATEGORY_NAMES.groceries,
  },
  {
    pattern: /лента(?![\p{L}])/iu,
    merchant: "Лента",
    categoryHint: RECEIPT_CATEGORY_NAMES.groceries,
  },
  {
    pattern: /дикси/i,
    merchant: "Дикси",
    categoryHint: RECEIPT_CATEGORY_NAMES.groceries,
  },
  {
    pattern: /ашан/i,
    merchant: "Ашан",
    categoryHint: RECEIPT_CATEGORY_NAMES.groceries,
  },
  {
    pattern: /самокат/i,
    merchant: "Самокат",
    categoryHint: RECEIPT_CATEGORY_NAMES.groceries,
  },
  {
    pattern: /яндекс\s+лавка/i,
    merchant: "Яндекс Лавка",
    categoryHint: RECEIPT_CATEGORY_NAMES.groceries,
  },
  {
    pattern: /кофейн|кофе|кафе|ресторан|пекарн/i,
    merchant: "",
    categoryHint: RECEIPT_CATEGORY_NAMES.cafes,
  },
  {
    pattern: /такси|метро|транспорт|автобус/i,
    merchant: "",
    categoryHint: RECEIPT_CATEGORY_NAMES.transport,
  },
];

const LEGAL_ENTITY_BRANDS: Array<{
  pattern: RegExp;
  merchant: string;
  categoryHint: string;
}> = [
  {
    pattern: /агроторг/i,
    merchant: "Пятёрочка",
    categoryHint: RECEIPT_CATEGORY_NAMES.groceries,
  },
  {
    pattern: /перекр[её]сток/i,
    merchant: "Перекрёсток",
    categoryHint: RECEIPT_CATEGORY_NAMES.groceries,
  },
  {
    pattern: /магнит/i,
    merchant: "Магнит",
    categoryHint: RECEIPT_CATEGORY_NAMES.groceries,
  },
];

const ITEM_OPERATION_RE =
  /(\d+(?:[.,]\d{1,2})?)[ \t]*[*xх×][ \t]*(\d+(?:[.,]\d{1,3})?)[ \t]*(?:шт\.?|кг\.?|г\.?|pcs\.?)?[ \t|]*(?:[=:][ \t|]*(\d+(?:[.,]\d{1,2})?))?/iu;

const INVALID_ITEM_NAME_RE =
  /^(?:наимен|товар|цена|кол-?во|колич|стоимост|итог|итого|сумма|ндс|скидк|фн|фд|фпд|оплат|карта|наличн|сдача|электронн|место\s+расч|адрес|инн|кпп|смена|кассир|чек(?![\p{L}]))/iu;

const MONEY_PATTERN = String.raw`\d{1,3}(?:[ \u00a0]\d{3})*[.,]\d{2}|\d+[.,]\d{2}`;

function cleanInline(value: string): string {
  return value
    .replace(/\u00a0/g, " ")
    .replace(/[ \t]+/g, " ")
    .trim();
}

export function normalizeRawText(value: string): string {
  return value
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map(cleanInline)
    .filter((line, index, lines) => line !== "" || (index > 0 && lines[index - 1] !== ""))
    .join("\n")
    .replace(/\n{2,}/g, "\n")
    .trim();
}

export function htmlToReadableText(html: string): string {
  const $ = load(html);
  $("script, style, head, noscript").remove();
  $("br").replaceWith("\n");
  $("td, th").each((_, element) => {
    $(element).append(" | ");
  });
  $("p, div, li, h1, h2, h3, h4, table, tr").each((_, element) => {
    $(element).append("\n");
  });
  const body = $("body").text() || $.root().text();
  return normalizeRawText(body);
}

function getEmailRawText(email: IncomingReceiptEmail): string {
  if (email.text?.trim()) return normalizeRawText(email.text);
  if (email.html?.trim()) return htmlToReadableText(email.html);
  return "";
}

function getHtmlRows(html?: string | null): string[][] {
  if (!html?.trim()) return [];

  const $ = load(html);
  const rows: string[][] = [];
  $("tr").each((_, row) => {
    const cells = $(row)
      .children("th, td")
      .toArray()
      .map((cell) => cleanInline($(cell).text()))
      .filter(Boolean);
    if (cells.length > 0) rows.push(cells);
  });
  return rows;
}

function findKnownBrand(value: string): { merchant: string; categoryHint: string } | null {
  for (const rule of BRAND_RULES) {
    if (rule.pattern.test(value)) {
      return { merchant: rule.merchant, categoryHint: rule.categoryHint };
    }
  }
  return null;
}

function extractSite(text: string, rows: string[][]): string | null {
  for (const row of rows) {
    const labelIndex = row.findIndex((cell) => /Место\s+расч[её]тов/i.test(cell));
    if (labelIndex >= 0 && row[labelIndex + 1]) {
      return cleanInline(row[labelIndex + 1].replace(/^[|:\s]+/, ""));
    }
  }

  const line = text
    .split("\n")
    .find((candidate) => /Место\s+расч[её]тов/i.test(candidate));
  if (!line) return null;

  const afterLabel = line.replace(
    /^.*?Место\s+расч[её]тов\s*[:|]?\s*/i,
    "",
  );
  return cleanInline(afterLabel.replace(/^[|:\s]+/, "")) || null;
}

function extractLegalName(subject: string, text: string): string | null {
  const subjectMatch = subject.match(
    /(?:ООО|АО|ПАО|ЗАО|ИП)\s*[«"]?([^«»"\n,]{2,100})[»"]?/i,
  );
  if (subjectMatch?.[1]) return cleanInline(subjectMatch[1]);

  const textMatch = text.match(
    /(?:ООО|АО|ПАО|ЗАО|ИП)\s*[«"]?([^«»"\n,]{2,100})[»"]?/i,
  );
  return textMatch?.[1] ? cleanInline(textMatch[1]) : null;
}

function extractMerchant(
  subject: string,
  text: string,
  rows: string[][],
): MerchantMatch | null {
  const site = extractSite(text, rows);
  const legalName = extractLegalName(subject, text);

  const siteBrand = site ? findKnownBrand(site) : null;
  if (siteBrand?.merchant) {
    return { merchant: siteBrand.merchant, legalName, categoryHint: siteBrand.categoryHint };
  }

  const subjectBrand = findKnownBrand(subject);
  if (subjectBrand?.merchant) {
    return {
      merchant: subjectBrand.merchant,
      legalName,
      categoryHint: subjectBrand.categoryHint,
    };
  }

  if (legalName) {
    const legalBrand = LEGAL_ENTITY_BRANDS.find((rule) =>
      rule.pattern.test(legalName),
    );
    if (legalBrand) {
      return {
        merchant: legalBrand.merchant,
        legalName,
        categoryHint: legalBrand.categoryHint,
      };
    }
  }

  if (site) {
    const siteTail = site.includes("-")
      ? cleanInline(site.slice(site.lastIndexOf("-") + 1))
      : "";
    if (/^[А-Яа-яЁёA-Za-z0-9\s.'«»]+$/.test(siteTail) && siteTail.length >= 3) {
      return {
        merchant: siteTail,
        legalName,
        categoryHint: findKnownBrand(siteTail)?.categoryHint ?? RECEIPT_CATEGORY_NAMES.other,
      };
    }
  }

  if (legalName) {
    const pretty = legalName
      .toLocaleLowerCase("ru-RU")
      .replace(/(^|\s)(\p{L})/gu, (_, prefix: string, letter: string) =>
        `${prefix}${letter.toLocaleUpperCase("ru-RU")}`,
      );
    return {
      merchant: pretty,
      legalName,
      categoryHint: RECEIPT_CATEGORY_NAMES.other,
    };
  }

  const genericBrand = findKnownBrand(`${subject}\n${text}`);
  if (genericBrand?.merchant) {
    return {
      merchant: genericBrand.merchant,
      legalName,
      categoryHint: genericBrand.categoryHint,
    };
  }

  return null;
}

function extractPurchaseDate(text: string, timeZone: string): Date | null {
  const labelled = new RegExp(
    String.raw`Дата\s*[|:]?\s*Время\s*[|:]?\s*(\d{2})[./](\d{2})[./](\d{4})\s*[|:]?\s*(\d{2}):(\d{2})`,
    "iu",
  ).exec(text);

  const generic =
    labelled ??
    /(\d{2})[./](\d{2})[./](\d{4})[^\d]{0,40}(\d{2}):(\d{2})/u.exec(text);

  if (!generic) return null;

  const [, day, month, year, hour, minute] = generic;
  const datePart = parseDateOnly(
    `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`,
  );
  if (!datePart) return null;

  const hours = Number(hour);
  const minutes = Number(minute);
  if (hours > 23 || minutes > 59) return null;

  return zonedDateTimeToUtc(datePart, timeZone, {
    hour: hours,
    minute: minutes,
  });
}

function extractFiscal(text: string): ReceiptFiscalData {
  function valueFor(label: string, minLength: number): string | null {
    const pattern = new RegExp(
      String.raw`${label}[^0-9]{0,12}([0-9 \t|]{${minLength},40})`,
      "iu",
    );
    const match = pattern.exec(text);
    if (!match?.[1]) return null;
    const digits = match[1].replace(/\D/g, "");
    return digits.length >= minLength ? digits : null;
  }

  return {
    fn: valueFor("ФН", 10),
    fd: valueFor("ФД", 1),
    fpd: valueFor("ФПД", 1),
  };
}

function rublesToKopecks(value: string): number | null {
  const normalized = value.replace(/[ \u00a0]/g, "").replace(",", ".");
  const amount = Number(normalized);
  if (!Number.isFinite(amount) || amount <= 0) return null;
  return Math.round(amount * 100);
}

function parseQuantity(value: string): string | null {
  const quantity = Number(value.replace(",", "."));
  if (!Number.isFinite(quantity) || quantity <= 0) return null;
  return String(Number(quantity.toFixed(3)));
}

function cleanItemName(value: string): string {
  return cleanInline(value)
    .replace(/^[\s\d]+[.)]\s*/, "")
    .replace(/[|]+/g, " ")
    .replace(/^[\s:;,.–—-]+|[\s:;,.–—-]+$/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function isValidItemName(name: string): boolean {
  return (
    name.length >= 2 &&
    name.length <= 220 &&
    !INVALID_ITEM_NAME_RE.test(name) &&
    /[А-Яа-яЁёA-Za-z]/u.test(name)
  );
}

function findItemNameAbove(strings: string[], index: number): string {
  let inspected = 0;

  for (let cursor = index - 1; cursor >= 0 && inspected < 12; cursor -= 1) {
    const raw = strings[cursor];
    if (!raw || /^[\s|]+$/.test(raw)) continue;

    // Do not walk past the previous item's price/quantity line.
    if (ITEM_OPERATION_RE.test(raw)) return "";

    inspected += 1;
    const candidate = cleanItemName(raw);
    if (isValidItemName(candidate)) return candidate;

    if (
      inspected > 3 &&
      /(?:итог|ндс|способ расчета|предмет расчета|кассир|фн|фд|фпд)/iu.test(raw)
    ) {
      return "";
    }
  }

  return "";
}

function extractItemsFromStrings(
  strings: string[],
  options: { usePreviousLine: boolean },
): ParsedReceiptItem[] {
  const items: ParsedReceiptItem[] = [];

  for (let index = 0; index < strings.length; index += 1) {
    const line = strings[index];
    const match = ITEM_OPERATION_RE.exec(line);
    if (!match || match.index === undefined) continue;

    const price = rublesToKopecks(match[1]);
    const quantity = parseQuantity(match[2]);
    if (!price || !quantity) continue;

    let name = cleanItemName(line.slice(0, match.index));
    if (!isValidItemName(name) && options.usePreviousLine) {
      name = findItemNameAbove(strings, index);
    }
    if (!isValidItemName(name)) continue;

    const total = match[3]
      ? rublesToKopecks(match[3])
      : Math.round(Number(quantity) * price);
    if (!total || total <= 0) continue;

    items.push({ name, quantity, price, total });
  }

  return items;
}

function extractItems(text: string, rows: string[][]): ParsedReceiptItem[] {
  if (rows.length > 0) {
    const fromRows = extractItemsFromStrings(
      rows.map((row) => row.join(" | ")),
      { usePreviousLine: false },
    );
    if (fromRows.length > 0) return fromRows;
  }

  return extractItemsFromStrings(
    text.split("\n").map(cleanInline).filter(Boolean),
    { usePreviousLine: true },
  );
}

function extractTotal(
  text: string,
  rows: string[][],
  items: ParsedReceiptItem[],
  subject: string,
): number | null {
  const strings = [
    ...rows.map((row) => row.join(" | ")),
    ...text.split("\n"),
  ];

  for (const line of strings) {
    if (!/(?:^|\|)\s*итог(?![\p{L}])/iu.test(line)) continue;
    const money = new RegExp(MONEY_PATTERN, "u").exec(
      line.replace(/^.*?итог\s*[|:]?\s*/iu, ""),
    );
    if (money) {
      const parsed = rublesToKopecks(money[0]);
      if (parsed) return parsed;
    }
  }

  const subjectMoney = new RegExp(
    String.raw`Чек\s+на\s+(${MONEY_PATTERN})\s*₽`,
    "iu",
  ).exec(subject);
  if (subjectMoney) {
    const parsed = rublesToKopecks(subjectMoney[1]);
    if (parsed) return parsed;
  }

  if (items.length > 0) {
    return items.reduce((sum, item) => sum + item.total, 0);
  }

  return null;
}

function partialResult(
  status: ReceiptParseFailure["status"],
  reason: string,
  rawText: string,
  extra: {
    fiscal: ReceiptFiscalData;
    items?: ParsedReceiptItem[];
    merchant?: MerchantMatch | null;
    total?: number | null;
    spentAt?: Date | null;
  },
): ReceiptParseFailure {
  return {
    ok: false,
    status,
    reason,
    rawText,
    fiscal: extra.fiscal,
    items: extra.items ?? [],
    merchant: extra.merchant?.merchant ?? null,
    total: extra.total ?? null,
    spentAt: extra.spentAt ?? null,
  };
}

export function parseBeelineReceipt(
  email: IncomingReceiptEmail,
  timeZone = APP_TIMEZONE,
): ReceiptParseResult {
  const rawText = getEmailRawText(email);
  const rows = getHtmlRows(email.html);
  const fiscal = extractFiscal(`${rawText}\n${rows.map((row) => row.join(" ")).join("\n")}`);
  const merchant = extractMerchant(email.subject, rawText, rows);
  const spentAt = extractPurchaseDate(
    [rawText, ...rows.map((row) => row.join(" | "))].join("\n"),
    timeZone,
  );
  const items = extractItems(rawText, rows);
  const total = extractTotal(rawText, rows, items, email.subject);

  if (!rawText) {
    return partialResult("FAILED", "В письме нет текстовой или HTML-части", "", {
      fiscal,
      merchant,
      spentAt,
      total,
      items,
    });
  }

  if (!merchant) {
    return partialResult(
      "FAILED",
      "Не удалось определить магазин в чеке",
      rawText,
      { fiscal, merchant, spentAt, total, items },
    );
  }

  if (!spentAt) {
    return partialResult(
      "FAILED",
      "Не удалось распознать дату и время покупки",
      rawText,
      { fiscal, merchant, spentAt, total, items },
    );
  }

  if (items.length === 0) {
    return partialResult(
      "FAILED",
      "Не удалось распознать товарные позиции чека",
      rawText,
      { fiscal, merchant, spentAt, total, items },
    );
  }

  if (!total) {
    return partialResult(
      "FAILED",
      "Не удалось распознать итоговую сумму чека",
      rawText,
      { fiscal, merchant, spentAt, total, items },
    );
  }

  const parsedSpentAt = spentAt;
  return {
    ok: true,
    receipt: {
      merchant: merchant.merchant,
      legalName: merchant.legalName,
      categoryHint: merchant.categoryHint,
      total,
      currency: "RUB",
      spentAt: parsedSpentAt,
      items,
      fiscal,
      rawText,
    },
  };
}

const RUSSIAN_MONTHS: Record<string, number> = {
  января: 1,
  февраля: 2,
  марта: 3,
  апреля: 4,
  мая: 5,
  июня: 6,
  июля: 7,
  августа: 8,
  сентября: 9,
  октября: 10,
  ноября: 11,
  декабря: 12,
};

function parseRussianDateTime(text: string, timeZone: string): Date | null {
  const match =
    /(\d{1,2})\s+([а-яё]+)\s+(\d{4})[^\d]{0,24}(\d{1,2}):(\d{2})/iu.exec(
      text,
    );
  if (!match) return null;

  const month = RUSSIAN_MONTHS[match[2].toLocaleLowerCase("ru-RU")];
  if (!month) return null;

  const datePart = parseDateOnly(
    `${match[3]}-${String(month).padStart(2, "0")}-${match[1].padStart(2, "0")}`,
  );
  if (!datePart) return null;

  const hours = Number(match[4]);
  const minutes = Number(match[5]);
  if (hours > 23 || minutes > 59) return null;

  return zonedDateTimeToUtc(datePart, timeZone, { hour: hours, minute: minutes });
}

function extractNumberOfLines(text: string): string[] {
  return text
    .split("\n")
    .map(cleanInline)
    .filter(Boolean);
}

function extractOfdRuMerchant(email: IncomingReceiptEmail, rawText: string): string | null {
  const subjectMatch = /от\s*[«"]?([^«»"\n]+?)[»"]?\s*$/iu.exec(email.subject);
  if (subjectMatch?.[1]) return cleanInline(subjectMatch[1]);

  const lines = extractNumberOfLines(rawText);
  const yIndex = lines.findIndex((line) => line === "у");
  if (yIndex >= 0) {
    for (const line of lines.slice(yIndex + 1, yIndex + 5)) {
      if (/^(?:ООО|ИП|АО|ПАО|ЗАО)\s+/iu.test(line)) {
        return cleanInline(line.replace(/\|.*$/, ""));
      }
    }
  }

  const legalLine = lines.find((line) =>
    /^(?:ООО|ИП|АО|ПАО|ЗАО)\s+/iu.test(line),
  );
  return legalLine ? cleanInline(legalLine.replace(/\|.*$/, "")) : null;
}

function extractOfdRuItems(rawText: string): ParsedReceiptItem[] {
  const items: ParsedReceiptItem[] = [];
  const blockRe =
    /(?:^|\n)\s*\d+\.\s*\|\s*([^\n|]+?)\s*\|([\s\S]*?)(?=\n\s*\d+\.\s*\||\n\s*Проверка чека|\n\s*Скачать|$)/giu;

  for (const match of rawText.matchAll(blockRe)) {
    const name = cleanItemName(match[1]);
    if (!isValidItemName(name)) continue;

    const block = match[2];
    const quantityPrice =
      /(\d+(?:[.,]\d{1,3})?)\s*(?:шт\.?|Шт\.?)?\s*[×x*]\s*([\d\s]+[.,]\d{2})\s*₽/iu.exec(
        block,
      );
    if (!quantityPrice) continue;

    const quantity = parseQuantity(quantityPrice[1]);
    const price = rublesToKopecks(quantityPrice[2]);
    if (!quantity || !price) continue;

    const rubleMatches = Array.from(
      block.matchAll(/([\d\s]+[.,]\d{2})\s*₽/gu),
    );
    const lastAmount = rubleMatches.at(-1)?.[1];
    const total = lastAmount
      ? rublesToKopecks(lastAmount)
      : Math.round(Number(quantity) * price);
    if (!total) continue;

    items.push({ name, quantity, price, total });
  }

  return items;
}

function extractOneOfdMerchant(rawText: string): string | null {
  const line = extractNumberOfLines(rawText).find((candidate) =>
    /^(?:ООО|ИП|АО|ПАО|ЗАО)\s+[^|]+/iu.test(candidate),
  );
  return line ? cleanInline(line.replace(/\|.*$/, "")) : null;
}

function extractOneOfdItems(rawText: string): ParsedReceiptItem[] {
  const lines = extractNumberOfLines(rawText);
  const items: ParsedReceiptItem[] = [];

  for (let index = 0; index < lines.length; index += 1) {
    const start = /^\d+\.\s*\|\s*(.*)$/u.exec(lines[index]);
    if (!start) continue;

    let name = cleanItemName(start[1] ?? "");
    let cursor = index + 1;

    if (!isValidItemName(name)) {
      while (cursor < lines.length) {
        const candidate = lines[cursor];
        cursor += 1;
        if (/^\|+$/.test(candidate)) continue;
        name = cleanItemName(candidate.replace(/\|/g, " "));
        break;
      }
    }
    if (!isValidItemName(name)) continue;

    const fields: string[] = [];
    while (cursor < lines.length) {
      const line = lines[cursor];
      if (/^\d+\.\s*\|/.test(line)) break;
      if (/^ИТОГО\b/iu.test(line)) break;

      const cleaned = cleanInline(line.replace(/\|/g, " "));
      if (cleaned) fields.push(cleaned);
      cursor += 1;
    }

    const unitIndex = fields.findIndex((value) => /^шт\.?$/iu.test(value));
    let quantity: string | null = null;
    let price: number | null = null;
    let total: number | null = null;

    if (unitIndex >= 2) {
      const quantityRaw = /\d+(?:[.,]\d+)?/u.exec(fields[unitIndex - 1])?.[0];
      const priceRaw = /\d+(?:[.,]\d{1,2})?/u.exec(fields[unitIndex - 2])?.[0];
      quantity = quantityRaw ? parseQuantity(quantityRaw) : null;
      price = priceRaw ? rublesToKopecks(priceRaw) : null;

      for (const value of fields.slice(unitIndex + 1)) {
        const amount = /(\d[\d\s]*[.,]\d{2})/u.exec(value)?.[1];
        if (!amount) continue;
        total = rublesToKopecks(amount);
        break;
      }
    }

    if (quantity && price && total) {
      items.push({ name, quantity, price, total });
    }

    index = cursor - 1;
  }

  return items;
}

export function parseOfdRuReceipt(
  email: IncomingReceiptEmail,
  timeZone = APP_TIMEZONE,
): ReceiptParseResult {
  const rawText = getEmailRawText(email);
  const rows = getHtmlRows(email.html);
  const fiscal = extractFiscal(
    `${rawText}\n${rows.map((row) => row.join(" ")).join("\n")}`,
  );
  const merchant = extractOfdRuMerchant(email, rawText);
  const spentAt = parseRussianDateTime(rawText, timeZone);
  const items = extractOfdRuItems(rawText);
  const subjectTotal = /Кассовый чек\s+([\d\s]+[.,]\d{2})\s*₽/iu.exec(
    email.subject,
  )?.[1];
  const rawTotal =
    /от[\s\S]{0,120}?на\s*\n?\s*([\d\s]+[.,]\d{2})\s*₽/iu.exec(
      rawText,
    )?.[1] ?? /ИТОГО[^\d]{0,20}([\d\s]+[.,]\d{2})/iu.exec(rawText)?.[1];
  const total = rublesToKopecks(subjectTotal ?? rawTotal ?? "");

  if (!rawText) {
    return partialResult("FAILED", "В письме нет текста чека", "", {
      fiscal,
      merchant: merchant ? { merchant, legalName: merchant, categoryHint: RECEIPT_CATEGORY_NAMES.other } : null,
      spentAt,
      total,
      items,
    });
  }
  if (!merchant) {
    return partialResult("FAILED", "Не удалось определить продавца в чеке OFD.ru", rawText, {
      fiscal,
      merchant: null,
      spentAt,
      total,
      items,
    });
  }
  if (!spentAt) {
    return partialResult("FAILED", "Не удалось распознать дату покупки в чеке OFD.ru", rawText, {
      fiscal,
      merchant: { merchant, legalName: merchant, categoryHint: RECEIPT_CATEGORY_NAMES.other },
      spentAt,
      total,
      items,
    });
  }
  if (!total) {
    return partialResult("FAILED", "Не удалось распознать итоговую сумму в чеке OFD.ru", rawText, {
      fiscal,
      merchant: { merchant, legalName: merchant, categoryHint: RECEIPT_CATEGORY_NAMES.other },
      spentAt,
      total,
      items,
    });
  }
  if (items.length === 0) {
    return partialResult("FAILED", "Не удалось распознать позиции в чеке OFD.ru", rawText, {
      fiscal,
      merchant: { merchant, legalName: merchant, categoryHint: RECEIPT_CATEGORY_NAMES.other },
      spentAt,
      total,
      items,
    });
  }

  const categoryHint = /подписк/iu.test(rawText)
    ? RECEIPT_CATEGORY_NAMES.subscriptions
    : RECEIPT_CATEGORY_NAMES.other;

  return {
    ok: true,
    receipt: {
      merchant,
      legalName: merchant,
      categoryHint,
      total,
      currency: "RUB",
      spentAt,
      items,
      fiscal,
      rawText,
    },
  };
}

export function parseOneOfdReceipt(
  email: IncomingReceiptEmail,
  timeZone = APP_TIMEZONE,
): ReceiptParseResult {
  const rawText = getEmailRawText(email);
  const rows = getHtmlRows(email.html);
  const fiscal = extractFiscal(
    `${rawText}\n${rows.map((row) => row.join(" ")).join("\n")}`,
  );
  const merchant = extractOneOfdMerchant(rawText);
  const spentAt = extractPurchaseDate(rawText, timeZone);
  const items = extractOneOfdItems(rawText);
  const totalRaw =
    /ИТОГО:\s*\|?\s*([\d\s]+[.,]\d{2})/iu.exec(rawText)?.[1];
  const total = totalRaw ? rublesToKopecks(totalRaw) : null;

  const merchantMatch = merchant
    ? { merchant, legalName: merchant, categoryHint: RECEIPT_CATEGORY_NAMES.other }
    : null;

  if (!rawText) {
    return partialResult("FAILED", "В письме нет текста чека 1-ОФД", "", {
      fiscal,
      merchant: merchantMatch,
      spentAt,
      total,
      items,
    });
  }
  if (!merchant) {
    return partialResult("FAILED", "Не удалось определить продавца в чеке 1-ОФД", rawText, {
      fiscal,
      merchant: null,
      spentAt,
      total,
      items,
    });
  }
  if (!spentAt) {
    return partialResult("FAILED", "Не удалось распознать дату покупки в чеке 1-ОФД", rawText, {
      fiscal,
      merchant: merchantMatch,
      spentAt,
      total,
      items,
    });
  }
  if (!total) {
    return partialResult("FAILED", "Не удалось распознать итоговую сумму в чеке 1-ОФД", rawText, {
      fiscal,
      merchant: merchantMatch,
      spentAt,
      total,
      items,
    });
  }
  if (items.length === 0) {
    return partialResult("FAILED", "Не удалось распознать позиции в чеке 1-ОФД", rawText, {
      fiscal,
      merchant: merchantMatch,
      spentAt,
      total,
      items,
    });
  }

  const categoryHint = /подписк|яндекс\s*плюс|yoomoney/iu.test(rawText)
    ? RECEIPT_CATEGORY_NAMES.subscriptions
    : RECEIPT_CATEGORY_NAMES.other;

  return {
    ok: true,
    receipt: {
      merchant,
      legalName: merchant,
      categoryHint,
      total,
      currency: "RUB",
      spentAt,
      items,
      fiscal,
      rawText,
    },
  };
}

export function parseFallbackReceipt(
  email: IncomingReceiptEmail,
  timeZone = APP_TIMEZONE,
): ReceiptParseResult {
  const rawText = getEmailRawText(email);
  const rows = getHtmlRows(email.html);
  const fiscal = extractFiscal(`${rawText}\n${rows.map((row) => row.join(" ")).join("\n")}`);
  const merchant = extractMerchant(email.subject, rawText, rows);
  const spentAt = extractPurchaseDate(rawText, timeZone);
  const items = extractItems(rawText, rows);
  const total = extractTotal(rawText, rows, items, email.subject);

  if (!rawText || rawText.length < 20) {
    return partialResult(
      "FAILED",
      "Не удалось получить содержимое письма",
      rawText,
      { fiscal, merchant, spentAt, total, items },
    );
  }

  return partialResult(
    "PENDING",
    "Формат письма этого ОФД пока не поддерживается автоматическим импортом. Проверьте чек вручную",
    rawText,
    { fiscal, merchant, spentAt, total, items },
  );
}

export function parseReceiptEmail(
  email: IncomingReceiptEmail,
  timeZone = APP_TIMEZONE,
): ReceiptParseResult {
  const sender = email.senderEmail.toLowerCase();

  if (sender === BEELINE_RECEIPT_SENDER) {
    return parseBeelineReceipt(email, timeZone);
  }

  if (sender === "noreply@ofd.ru") {
    return parseOfdRuReceipt(email, timeZone);
  }

  if (sender === "echeck@1-ofd.ru") {
    return parseOneOfdReceipt(email, timeZone);
  }

  return parseFallbackReceipt(email, timeZone);
}
