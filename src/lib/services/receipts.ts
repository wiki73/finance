import { Prisma } from "@prisma/client";

import { kickReceiptItemClassification } from "@/lib/ai/receipt-classifier";
import { suggestCategoryByRules } from "@/lib/ai/rules";
import { ConflictError, NotFoundError } from "@/lib/errors";
import {
  endOfZonedDayExclusive,
  enumerateDateOnly,
  getMonthDates,
  getZonedDateOnly,
  startOfZonedDay,
  toDateOnlyString,
  toMonthKey,
} from "@/lib/dates";
import { formatMonthLabel } from "@/lib/format";
import type { ResolvedDateFilter } from "@/lib/filters";
import { prisma } from "@/lib/prisma";
import {
  ensureCategoryExists,
  getDefaultCategoryId,
  listCategories,
} from "@/lib/services/categories";
import type { ReceiptQuery, TransferReceiptInput } from "@/lib/validations/receipt";
import type {
  ItemCategorySource,
  ProblemReceiptDTO,
  ReceiptAnalyticsDTO,
  ReceiptCategoryAnalyticsDTO,
  ReceiptDetailDTO,
  ReceiptItemDTO,
  ReceiptOverview,
  ReceiptStatus,
  ReceiptSummaryDTO,
  ReceiptTrendPointDTO,
  TopProductDTO,
} from "@/types";

const categorySelect = {
  id: true,
  name: true,
  color: true,
  icon: true,
} satisfies Prisma.CategorySelect;

const receiptSummarySelect = {
  id: true,
  status: true,
  merchant: true,
  total: true,
  currency: true,
  spentAt: true,
  subject: true,
  senderEmail: true,
  receivedAt: true,
  parsedAt: true,
  _count: { select: { items: true } },
} satisfies Prisma.ReceiptSelect;

const problemReceiptSelect = {
  ...receiptSummarySelect,
  fn: true,
  fd: true,
  fpd: true,
  parseError: true,
  createdAt: true,
} satisfies Prisma.ReceiptSelect;

const receiptDetailSelect = {
  ...receiptSummarySelect,
  expenseId: true,
  rawText: true,
  imageUrl: true,
  parseError: true,
  fn: true,
  fd: true,
  fpd: true,
  createdAt: true,
  expense: { select: { origin: true } },
  items: {
    orderBy: { position: "asc" as const },
    select: {
      id: true,
      name: true,
      quantity: true,
      price: true,
      total: true,
      foodGroupSource: true,
      foodGroup: { select: categorySelect },
    },
  },
} satisfies Prisma.ReceiptSelect;

type ReceiptSummarySource = Prisma.ReceiptGetPayload<{
  select: typeof receiptSummarySelect;
}>;

type ProblemReceiptSource = Prisma.ReceiptGetPayload<{
  select: typeof problemReceiptSelect;
}>;

type ReceiptDetailSource = Prisma.ReceiptGetPayload<{
  select: typeof receiptDetailSelect;
}>;

function toReceiptSummary(receipt: ReceiptSummarySource): ReceiptSummaryDTO {
  return {
    id: receipt.id,
    status: receipt.status,
    merchant: receipt.merchant,
    total: receipt.total,
    currency: receipt.currency,
    spentAt: receipt.spentAt?.toISOString() ?? null,
    subject: receipt.subject,
    senderEmail: receipt.senderEmail,
    receivedAt: receipt.receivedAt?.toISOString() ?? null,
    parsedAt: receipt.parsedAt?.toISOString() ?? null,
    itemCount: receipt._count.items,
  };
}

function toProblemReceipt(receipt: ProblemReceiptSource): ProblemReceiptDTO {
  return {
    ...toReceiptSummary(receipt),
    fn: receipt.fn,
    fd: receipt.fd,
    fpd: receipt.fpd,
    parseError: receipt.parseError,
    createdAt: receipt.createdAt.toISOString(),
  };
}

function toReceiptItem(item: ReceiptDetailSource["items"][number]): ReceiptItemDTO {
  return {
    id: item.id,
    name: item.name,
    quantity: item.quantity.toString(),
    price: item.price,
    total: item.total,
    foodGroup: item.foodGroup,
    foodGroupSource: item.foodGroupSource as ItemCategorySource,
  };
}

function toReceiptDetail(receipt: ReceiptDetailSource): ReceiptDetailDTO {
  return {
    ...toReceiptSummary(receipt),
    expenseId: receipt.expenseId,
    // Legacy auto-imported expenses are still hidden from finance; the receipt
    // is considered transferred only after the explicit user action flips the
    // linked expense to MANUAL.
    transferredToFinance: Boolean(
      receipt.expenseId && receipt.expense?.origin === "MANUAL",
    ),
    rawText: receipt.rawText,
    imageUrl: receipt.imageUrl,
    parseError: receipt.parseError,
    fn: receipt.fn,
    fd: receipt.fd,
    fpd: receipt.fpd,
    createdAt: receipt.createdAt.toISOString(),
    items: receipt.items.map(toReceiptItem),
  };
}

function receiptDateWhere(
  from: Date | null,
  toExclusive: Date | null,
): Prisma.ReceiptWhereInput | undefined {
  if (!from && !toExclusive) return undefined;
  return {
    OR: [
      {
        spentAt: {
          ...(from ? { gte: from } : {}),
          ...(toExclusive ? { lt: toExclusive } : {}),
        },
      },
      {
        spentAt: null,
        receivedAt: {
          ...(from ? { gte: from } : {}),
          ...(toExclusive ? { lt: toExclusive } : {}),
        },
      },
    ],
  };
}

export async function listReceipts(
  ownerId: string,
  filter: ResolvedDateFilter & {
    status?: ReceiptQuery["status"];
    categoryId?: string;
  },
  limit = 200,
): Promise<ReceiptSummaryDTO[]> {
  const status = filter.status ?? "ALL";
  const dateWhere = receiptDateWhere(filter.from, filter.toExclusive);

  const where: Prisma.ReceiptWhereInput = {
    ownerId,
    ...(status === "PROBLEM"
      ? { status: { in: ["PENDING", "FAILED"] } }
      : status && status !== "ALL"
        ? { status }
        : {}),
    ...(filter.categoryId
      ? { items: { some: { foodGroupId: filter.categoryId } } }
      : {}),
    ...(dateWhere ?? {}),
  };

  const receipts = await prisma.receipt.findMany({
    where,
    orderBy: [
      { spentAt: { sort: "desc", nulls: "last" } },
      { receivedAt: { sort: "desc", nulls: "last" } },
      { createdAt: "desc" },
    ],
    take: limit,
    select: receiptSummarySelect,
  });

  return receipts.map(toReceiptSummary);
}

export async function listProblemReceipts(
  ownerId: string,
  limit = 20,
): Promise<ProblemReceiptDTO[]> {
  const receipts = await prisma.receipt.findMany({
    where: { ownerId, status: { in: ["PENDING", "FAILED"] } },
    orderBy: [{ receivedAt: "desc" }, { createdAt: "desc" }],
    take: limit,
    select: problemReceiptSelect,
  });

  return receipts.map(toProblemReceipt);
}

export async function getReceiptOverview(
  ownerId: string,
): Promise<ReceiptOverview> {
  const [grouped, latestParsed] = await Promise.all([
    prisma.receipt.groupBy({
      by: ["status"],
      where: { ownerId },
      _count: { _all: true },
    }),
    prisma.receipt.findFirst({
      where: {
        ownerId,
        status: "PARSED",
        externalMessageId: { not: null },
      },
      orderBy: { createdAt: "desc" },
      select: { createdAt: true },
    }),
  ]);

  const counts: Record<ReceiptStatus, number> = {
    PENDING: 0,
    PARSED: 0,
    FAILED: 0,
  };

  for (const item of grouped) {
    counts[item.status] = item._count._all;
  }

  return {
    counts,
    latestImportAt: latestParsed?.createdAt.toISOString() ?? null,
  };
}

export async function getReceiptDetail(
  ownerId: string,
  id: string,
): Promise<ReceiptDetailDTO> {
  const receipt = await prisma.receipt.findFirst({
    where: { id, ownerId },
    select: receiptDetailSelect,
  });

  if (!receipt) throw new NotFoundError("Чек не найден");
  return toReceiptDetail(receipt);
}

/// Explicit manual link between a receipt and an already existing finance
/// operation. It never changes the operation amount/category or starts AI.
export async function attachReceiptToExpense(
  ownerId: string,
  receiptId: string,
  expenseId: string,
): Promise<ReceiptSummaryDTO> {
  const receipt = await prisma.receipt.findFirst({
    where: { id: receiptId, ownerId },
    select: { id: true, expenseId: true },
  });

  if (!receipt) throw new NotFoundError("Чек не найден");
  if (receipt.expenseId && receipt.expenseId !== expenseId) {
    throw new ConflictError("Чек уже привязан к другой операции");
  }

  const expense = await prisma.expense.findFirst({
    where: { id: expenseId, ownerId },
    select: { id: true, origin: true },
  });
  if (!expense || expense.origin !== "MANUAL") {
    throw new NotFoundError("Операция не найдена");
  }

  const updated = await prisma.receipt.update({
    where: { id: receiptId },
    data: {
      expense: { connect: { id: expenseId } },
      status: "PARSED",
      parsedAt: new Date(),
      parseError: null,
    },
    select: receiptSummarySelect,
  });

  return toReceiptSummary(updated);
}

/// Explicit user action: move a receipt amount into the main finance tracker.
/// If a legacy auto-created expense exists, it is preserved and becomes a
/// normal manual operation instead of creating a duplicate.
export async function transferReceiptToFinance(
  ownerId: string,
  receiptId: string,
  input: TransferReceiptInput,
): Promise<{ expenseId: string }> {
  const receipt = await prisma.receipt.findFirst({
    where: { id: receiptId, ownerId },
    select: {
      id: true,
      expenseId: true,
      merchant: true,
      total: true,
      currency: true,
      spentAt: true,
      receivedAt: true,
      subject: true,
      expense: { select: { id: true, origin: true, ownerId: true } },
    },
  });
  if (!receipt) throw new NotFoundError("Чек не найден");

  if (input.categoryId) await ensureCategoryExists(ownerId, input.categoryId);

  if (receipt.expenseId && receipt.expense) {
    if (receipt.expense.ownerId !== ownerId) {
      throw new NotFoundError("Чек не найден");
    }
    if (receipt.expense.origin === "MANUAL") {
      throw new ConflictError("Чек уже перенесён в финансы");
    }

    const updated = await prisma.expense.update({
      where: { id: receipt.expense.id },
      data: {
        origin: "MANUAL",
        ...(input.categoryId
          ? {
              categoryId: input.categoryId,
              categorySource: "USER" as const,
              aiStatus: "DONE" as const,
              aiReason: null,
              aiConfidence: null,
            }
          : {}),
      },
      select: { id: true },
    });
    return { expenseId: updated.id };
  }

  if (!receipt.total || receipt.total <= 0) {
    throw new ConflictError(
      "В чеке не указана итоговая сумма — заполните её вручную через новую операцию",
    );
  }

  let categoryId = input.categoryId;
  let categorySource: "USER" | "FALLBACK" = "USER";
  let aiReason: string | null = null;

  if (!categoryId) {
    const categories = await listCategories(ownerId);
    const suggestion = suggestCategoryByRules(receipt.merchant, receipt.subject, categories);
    if (suggestion) {
      categoryId = suggestion.category.id;
      categorySource = "FALLBACK";
      aiReason = suggestion.reason;
    } else {
      categoryId = await getDefaultCategoryId(ownerId);
      categorySource = "FALLBACK";
    }
  }

  const created = await prisma.$transaction(async (tx) => {
    const expense = await tx.expense.create({
      data: {
        ownerId,
        amount: receipt.total!,
        currency: receipt.currency,
        merchant: receipt.merchant ?? "Покупка по чеку",
        note: receipt.subject ? `Чек: ${receipt.subject}` : "Перенесено из раздела «Чеки»",
        spentAt: receipt.spentAt ?? receipt.receivedAt ?? new Date(),
        type: "EXPENSE",
        origin: "MANUAL",
        categoryId: categoryId!,
        categorySource,
        aiStatus: "DONE",
        aiReason,
      },
      select: { id: true },
    });

    await tx.receipt.update({
      where: { id: receipt.id },
      data: { expenseId: expense.id },
    });

    return expense;
  });

  return { expenseId: created.id };
}

export async function updateReceiptItemGroup(
  ownerId: string,
  receiptId: string,
  itemId: string,
  foodGroupId: string | null,
): Promise<ReceiptItemDTO> {
  const receipt = await prisma.receipt.findFirst({
    where: { id: receiptId, ownerId },
    select: { id: true },
  });
  if (!receipt) throw new NotFoundError("Чек не найден");

  const item = await prisma.receiptItem.findFirst({
    where: { id: itemId, receiptId },
    select: { id: true },
  });
  if (!item) throw new NotFoundError("Позиция чека не найдена");

  if (foodGroupId) {
    const group = await prisma.category.findFirst({
      where: { id: foodGroupId, ownerId },
      select: { id: true, parentId: true },
    });
    if (!group || !group.parentId) {
      throw new NotFoundError("Раздел продуктов не найден");
    }
  }

  const updated = await prisma.receiptItem.update({
    where: { id: itemId },
    data: {
      foodGroupId,
      foodGroupSource: foodGroupId ? "USER" : "NONE",
    },
    select: {
      id: true,
      name: true,
      quantity: true,
      price: true,
      total: true,
      foodGroupSource: true,
      foodGroup: { select: categorySelect },
    },
  });

  return {
    id: updated.id,
    name: updated.name,
    quantity: updated.quantity.toString(),
    price: updated.price,
    total: updated.total,
    foodGroup: updated.foodGroup,
    foodGroupSource: updated.foodGroupSource,
  };
}

function formatDayShort(date: ReturnType<typeof getZonedDateOnly>): string {
  const value = new Date(Date.UTC(date.year, date.month - 1, date.day, 12));
  return new Intl.DateTimeFormat("ru-RU", {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
  })
    .format(value)
    .replace(".", "");
}

function normalizeProductName(value: string): string {
  return value
    .replace(/\u00a0/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLocaleLowerCase("ru-RU");
}

export async function getReceiptAnalytics(
  ownerId: string,
  filter: ResolvedDateFilter & { categoryId?: string },
  timeZone: string,
  now = new Date(),
): Promise<ReceiptAnalyticsDTO> {
  const categoryWhere: Prisma.ReceiptWhereInput | undefined = filter.categoryId
    ? { items: { some: { foodGroupId: filter.categoryId } } }
    : undefined;

  const dateWhere: Prisma.ReceiptWhereInput | undefined =
    filter.from || filter.toExclusive
      ? {
          spentAt: {
            ...(filter.from ? { gte: filter.from } : {}),
            ...(filter.toExclusive ? { lt: filter.toExclusive } : {}),
          },
        }
      : undefined;

  const currentMonth = getMonthDates(0, timeZone, now);
  const historyStart = getMonthDates(-11, timeZone, now).start;
  const historyFrom = startOfZonedDay(historyStart, timeZone);
  const historyTo = endOfZonedDayExclusive(currentMonth.end, timeZone);

  const [receipts, historyReceipts] = await Promise.all([
    prisma.receipt.findMany({
      where: {
        ownerId,
        status: "PARSED",
        total: { not: null },
        ...(dateWhere ?? {}),
        ...(categoryWhere ?? {}),
      },
      orderBy: [{ spentAt: "asc" }, { createdAt: "asc" }],
      select: {
        id: true,
        total: true,
        spentAt: true,
        items: {
          orderBy: { position: "asc" },
          select: {
            id: true,
            name: true,
            price: true,
            total: true,
            quantity: true,
            foodGroupId: true,
            foodGroup: { select: categorySelect },
          },
        },
      },
    }),
    prisma.receipt.findMany({
      where: {
        ownerId,
        status: "PARSED",
        total: { not: null },
        spentAt: { gte: historyFrom, lt: historyTo },
        ...(categoryWhere ?? {}),
      },
      orderBy: { spentAt: "asc" },
      select: { total: true, spentAt: true },
    }),
  ]);

  const filteredItems = receipts.flatMap((receipt) =>
    receipt.items
      .filter((item) => !filter.categoryId || item.foodGroupId === filter.categoryId)
      .map((item) => ({
        ...item,
        spentAt: receipt.spentAt as Date,
      })),
  );

  const totalSpend = receipts.reduce((sum, receipt) => sum + (receipt.total ?? 0), 0);
  const itemCount = filteredItems.length;
  const categorizedItemCount = filteredItems.filter((item) => item.foodGroupId).length;

  const categoryMap = new Map<string, ReceiptCategoryAnalyticsDTO>();
  for (const item of filteredItems) {
    const key = item.foodGroupId ?? "__uncategorized__";
    const existing = categoryMap.get(key);
    if (existing) {
      existing.total += item.total;
      existing.itemCount += 1;
    } else {
      categoryMap.set(key, {
        category: item.foodGroup
          ? {
              id: item.foodGroup.id,
              name: item.foodGroup.name,
              color: item.foodGroup.color,
              icon: item.foodGroup.icon,
            }
          : null,
        total: item.total,
        itemCount: 1,
        share: 0,
      });
    }
  }
  const itemTotal = Array.from(categoryMap.values()).reduce(
    (sum, item) => sum + item.total,
    0,
  );
  const byCategory = Array.from(categoryMap.values())
    .map((item) => ({
      ...item,
      share: itemTotal === 0 ? 0 : Math.round((item.total / itemTotal) * 100),
    }))
    .sort((a, b) => b.total - a.total);

  let daily: ReceiptTrendPointDTO[] = [];
  if (!filter.period.allTime && filter.fromDate && filter.toDate) {
    const dayMap = new Map<string, ReceiptTrendPointDTO>();
    for (const day of enumerateDateOnly(filter.fromDate, filter.toDate)) {
      const key = toDateOnlyString(day);
      dayMap.set(key, {
        key,
        label: formatDayShort(day),
        total: 0,
        receiptCount: 0,
      });
    }
    for (const receipt of receipts) {
      if (!receipt.spentAt) continue;
      const key = toDateOnlyString(getZonedDateOnly(receipt.spentAt, timeZone));
      const point = dayMap.get(key);
      if (!point) continue;
      point.total += receipt.total ?? 0;
      point.receiptCount += 1;
    }
    daily = Array.from(dayMap.values());
  }

  const monthBuckets: Array<{ year: number; month: number }> = [];
  for (let offset = -11; offset <= 0; offset += 1) {
    const month = getMonthDates(offset, timeZone, now).start;
    monthBuckets.push({ year: month.year, month: month.month });
  }
  const monthlyMap = new Map<string, ReceiptTrendPointDTO>();
  const monthly: ReceiptTrendPointDTO[] = monthBuckets.map(({ year, month }) => {
    const key = `${year.toString().padStart(4, "0")}-${month
      .toString()
      .padStart(2, "0")}`;
    const point = {
      key,
      label: formatMonthLabel(`${key}-15`, timeZone),
      total: 0,
      receiptCount: 0,
    };
    monthlyMap.set(key, point);
    return point;
  });
  for (const receipt of historyReceipts) {
    if (!receipt.spentAt) continue;
    const key = toMonthKey(getZonedDateOnly(receipt.spentAt, timeZone));
    const point = monthlyMap.get(key);
    if (!point) continue;
    point.total += receipt.total ?? 0;
    point.receiptCount += 1;
  }

  const productMap = new Map<
    string,
    {
      name: string;
      occurrences: number;
      total: number;
      prices: number[];
      lastPurchasedAt: Date | null;
    }
  >();

  for (const item of filteredItems) {
    const key = normalizeProductName(item.name);
    if (!key) continue;
    const existing = productMap.get(key);
    if (existing) {
      existing.occurrences += 1;
      existing.total += item.total;
      existing.prices.push(item.price);
      if (!existing.lastPurchasedAt || item.spentAt > existing.lastPurchasedAt) {
        existing.lastPurchasedAt = item.spentAt;
      }
    } else {
      productMap.set(key, {
        name: item.name.trim(),
        occurrences: 1,
        total: item.total,
        prices: [item.price],
        lastPurchasedAt: item.spentAt,
      });
    }
  }

  const topProducts: TopProductDTO[] = Array.from(productMap.values())
    .sort((a, b) => b.occurrences - a.occurrences || b.total - a.total)
    .slice(0, 10)
    .map((product) => {
      const latestPrice = product.prices[product.prices.length - 1] ?? 0;
      const previousPrice =
        product.prices.length >= 2
          ? product.prices[product.prices.length - 2]
          : null;
      const priceChangePercent =
        previousPrice && previousPrice > 0
          ? Math.round(((latestPrice - previousPrice) / previousPrice) * 1000) / 10
          : null;

      return {
        name: product.name,
        occurrences: product.occurrences,
        total: product.total,
        latestPrice,
        previousPrice,
        priceChangePercent,
        lastPurchasedAt: product.lastPurchasedAt?.toISOString() ?? null,
      };
    });

  return {
    period: filter.period,
    totalSpend,
    receiptCount: receipts.length,
    itemCount,
    averageReceipt: receipts.length > 0 ? Math.round(totalSpend / receipts.length) : 0,
    categorizedItemCount,
    uncategorizedItemCount: itemCount - categorizedItemCount,
    byCategory,
    daily,
    monthly,
    topProducts,
  };
}

/// Queues a budget-aware background pass for receipt items that local rules
/// could not classify. The import itself never waits for the model.
export function queueReceiptItemClassification(
  ownerId: string,
  receiptId: string,
): void {
  kickReceiptItemClassification(ownerId, receiptId);
}
