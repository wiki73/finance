import { Prisma } from "@prisma/client";

import { NotFoundError } from "@/lib/errors";
import type { ResolvedExpenseFilter } from "@/lib/filters";
import { prisma } from "@/lib/prisma";
import { kickAiWorker } from "@/lib/ai/worker";
import { suggestCategoryByRules } from "@/lib/ai/rules";
import {
  ensureCategoryExists,
  getDefaultCategoryId,
  listCategories,
} from "@/lib/services/categories";
import type {
  CreateExpenseInput,
  UpdateExpenseInput,
} from "@/lib/validations/expense";
import type {
  AttachableExpenseDTO,
  ExpenseDTO,
  ExpenseDetailDTO,
  ReceiptDetailDTO,
  ReceiptSummaryDTO,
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

const receiptDetailSelect = {
  id: true,
  expenseId: true,
  status: true,
  merchant: true,
  total: true,
  currency: true,
  spentAt: true,
  subject: true,
  senderEmail: true,
  receivedAt: true,
  parsedAt: true,
  rawText: true,
  imageUrl: true,
  parseError: true,
  fn: true,
  fd: true,
  fpd: true,
  createdAt: true,
  items: {
    orderBy: { position: "asc" },
    select: {
      id: true,
      name: true,
      quantity: true,
      price: true,
      total: true,
      foodGroupId: true,
      foodGroupSource: true,
      foodGroup: { select: categorySelect },
    },
  },
} satisfies Prisma.ReceiptSelect;

const expenseInclude = {
  category: { select: categorySelect },
  receipts: {
    orderBy: { createdAt: "desc" },
    take: 1,
    select: receiptSummarySelect,
  },
} satisfies Prisma.ExpenseInclude;

const expenseDetailInclude = {
  category: { select: categorySelect },
  receipts: {
    orderBy: { createdAt: "desc" },
    take: 1,
    select: receiptDetailSelect,
  },
} satisfies Prisma.ExpenseInclude;

type ExpenseWithRelations = Prisma.ExpenseGetPayload<{
  include: typeof expenseInclude;
}>;

type ExpenseWithReceiptDetail = Prisma.ExpenseGetPayload<{
  include: typeof expenseDetailInclude;
}>;

type ReceiptSummarySource = ExpenseWithRelations["receipts"][number];
type ReceiptDetailSource = ExpenseWithReceiptDetail["receipts"][number];

export function buildExpenseWhere(
  ownerId: string,
  filter: ResolvedExpenseFilter,
): Prisma.ExpenseWhereInput {
  const spentAt: Prisma.DateTimeFilter = {};
  if (filter.from) spentAt.gte = filter.from;
  if (filter.toExclusive) spentAt.lt = filter.toExclusive;

  const query = filter.q?.trim();

  return {
    ownerId,
    // Strict isolation: imported receipts never enter finance analytics.
    origin: "MANUAL",
    ...(filter.type ? { type: filter.type } : {}),
    ...(filter.categoryId ? { categoryId: filter.categoryId } : {}),
    ...(filter.from || filter.toExclusive ? { spentAt } : {}),
    ...(query
      ? {
          OR: [
            { merchant: { contains: query, mode: "insensitive" } },
            { note: { contains: query, mode: "insensitive" } },
          ],
        }
      : {}),
  };
}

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

function toReceiptDetail(receipt: ReceiptDetailSource): ReceiptDetailDTO {
  return {
    id: receipt.id,
    expenseId: receipt.expenseId,
    transferredToFinance: Boolean(receipt.expenseId),
    status: receipt.status,
    merchant: receipt.merchant,
    total: receipt.total,
    currency: receipt.currency,
    spentAt: receipt.spentAt?.toISOString() ?? null,
    subject: receipt.subject,
    senderEmail: receipt.senderEmail,
    receivedAt: receipt.receivedAt?.toISOString() ?? null,
    parsedAt: receipt.parsedAt?.toISOString() ?? null,
    rawText: receipt.rawText,
    imageUrl: receipt.imageUrl,
    parseError: receipt.parseError,
    fn: receipt.fn,
    fd: receipt.fd,
    fpd: receipt.fpd,
    createdAt: receipt.createdAt.toISOString(),
    itemCount: receipt.items.length,
    items: receipt.items.map((item) => ({
      id: item.id,
      name: item.name,
      quantity: item.quantity.toString(),
      price: item.price,
      total: item.total,
      foodGroup: item.foodGroup,
      foodGroupSource: item.foodGroupSource,
    })),
  };
}

function toExpenseDTO(expense: ExpenseWithRelations): ExpenseDTO {
  return {
    id: expense.id,
    amount: expense.amount,
    currency: expense.currency,
    merchant: expense.merchant,
    note: expense.note,
    spentAt: expense.spentAt.toISOString(),
    type: expense.type,
    origin: expense.origin,
    categoryId: expense.categoryId,
    category: expense.category,
    categorySource: expense.categorySource,
    aiStatus: expense.aiStatus,
    aiConfidence: expense.aiConfidence,
    aiReason: expense.aiReason,
    receipt: expense.receipts[0] ? toReceiptSummary(expense.receipts[0]) : null,
    createdAt: expense.createdAt.toISOString(),
    updatedAt: expense.updatedAt.toISOString(),
  };
}

function toExpenseDetailDTO(expense: ExpenseWithReceiptDetail): ExpenseDetailDTO {
  return {
    id: expense.id,
    amount: expense.amount,
    currency: expense.currency,
    merchant: expense.merchant,
    note: expense.note,
    spentAt: expense.spentAt.toISOString(),
    type: expense.type,
    origin: expense.origin,
    categoryId: expense.categoryId,
    category: expense.category,
    categorySource: expense.categorySource,
    aiStatus: expense.aiStatus,
    aiConfidence: expense.aiConfidence,
    aiReason: expense.aiReason,
    receipt: expense.receipts[0] ? toReceiptDetail(expense.receipts[0]) : null,
    createdAt: expense.createdAt.toISOString(),
    updatedAt: expense.updatedAt.toISOString(),
  };
}

export async function listExpenses(
  ownerId: string,
  filter: ResolvedExpenseFilter,
  limit = 200,
): Promise<ExpenseDTO[]> {
  const expenses = await prisma.expense.findMany({
    where: buildExpenseWhere(ownerId, filter),
    include: expenseInclude,
    orderBy: [{ spentAt: "desc" }, { createdAt: "desc" }],
    take: limit,
  });

  return expenses.map(toExpenseDTO);
}

export async function getExpenseById(
  ownerId: string,
  id: string,
): Promise<ExpenseDetailDTO> {
  const expense = await prisma.expense.findFirst({
    where: { id, ownerId },
    include: expenseDetailInclude,
  });

  if (!expense) throw new NotFoundError("Операция не найдена");
  return toExpenseDetailDTO(expense);
}

export async function listAttachableExpenses(
  ownerId: string,
  limit = 50,
): Promise<AttachableExpenseDTO[]> {
  const expenses = await prisma.expense.findMany({
    where: { ownerId, origin: "MANUAL", receipts: { none: {} } },
    orderBy: [{ spentAt: "desc" }, { createdAt: "desc" }],
    take: limit,
    select: {
      id: true,
      merchant: true,
      amount: true,
      currency: true,
      spentAt: true,
      type: true,
    },
  });

  return expenses.map((expense) => ({
    ...expense,
    spentAt: expense.spentAt.toISOString(),
  }));
}

export async function createExpense(
  ownerId: string,
  input: CreateExpenseInput,
): Promise<ExpenseDTO> {
  const hasExplicitCategory = Boolean(input.categoryId);
  let categoryId: string;
  let categorySource: "USER" | "PENDING" | "FALLBACK" = "USER";
  let aiStatus: "DONE" | "PENDING" = "DONE";
  let aiReason: string | null = null;
  let aiConfidence: number | null = null;

  if (hasExplicitCategory) {
    categoryId = input.categoryId!;
    await ensureCategoryExists(ownerId, categoryId);
  } else if (input.type === "EXPENSE") {
    const categories = await listCategories(ownerId);
    const suggestion = suggestCategoryByRules(
      input.merchant,
      input.note,
      categories,
    );

    if (suggestion) {
      // Deterministic rules resolve simple cases without spending an AI call.
      categoryId = suggestion.category.id;
      categorySource = "FALLBACK";
      aiStatus = "DONE";
      aiReason = suggestion.reason;
      aiConfidence = suggestion.confidence;
    } else {
      categoryId = await getDefaultCategoryId(ownerId);
      categorySource = "PENDING";
      aiStatus = "PENDING";
    }
  } else {
    categoryId = await getDefaultCategoryId(ownerId);
    categorySource = "FALLBACK";
    aiStatus = "DONE";
    aiReason = "Для дохода выбрана категория по умолчанию";
  }

  const expense = await prisma.expense.create({
    data: {
      ownerId,
      amount: input.amount,
      currency: input.currency,
      merchant: input.merchant ?? null,
      note: input.note ?? null,
      spentAt: input.spentAt,
      type: input.type,
      origin: "MANUAL",
      categoryId,
      categorySource,
      aiStatus,
      aiReason,
      aiConfidence,
      aiRunAt: new Date(),
    },
    include: expenseInclude,
  });

  if (aiStatus === "PENDING") kickAiWorker();

  return toExpenseDTO(expense);
}

export async function updateExpense(
  ownerId: string,
  id: string,
  input: UpdateExpenseInput,
): Promise<ExpenseDTO> {
  const existing = await prisma.expense.findFirst({
    where: { id, ownerId },
    select: {
      id: true,
      merchant: true,
      note: true,
      type: true,
      origin: true,
      categorySource: true,
      _count: { select: { receipts: true } },
    },
  });

  if (!existing) throw new NotFoundError("Операция не найдена");
  if (existing.origin !== "MANUAL") {
    throw new NotFoundError("Операция не найдена");
  }
  if (input.categoryId) await ensureCategoryExists(ownerId, input.categoryId);

  const data: Prisma.ExpenseUpdateInput = {};
  if (input.amount !== undefined) data.amount = input.amount;
  if (input.currency !== undefined) data.currency = input.currency;
  if (input.merchant !== undefined) data.merchant = input.merchant;
  if (input.note !== undefined) data.note = input.note;
  if (input.spentAt !== undefined) data.spentAt = input.spentAt;
  if (input.type !== undefined) data.type = input.type;

  const nextMerchant =
    input.merchant !== undefined ? input.merchant : existing.merchant;
  const nextNote = input.note !== undefined ? input.note : existing.note;
  const nextType = input.type ?? existing.type;
  const textChanged =
    (input.merchant !== undefined && nextMerchant !== existing.merchant) ||
    (input.note !== undefined && nextNote !== existing.note);

  if (input.categoryId !== undefined) {
    data.category = { connect: { id: input.categoryId } };
    data.categorySource = "USER";
    data.aiConfidence = null;
    data.aiReason = null;
    data.aiAttempts = 0;
    data.aiLastError = null;
    data.aiLockedAt = null;
    data.aiStatus = "DONE";
    data.aiRunAt = new Date();
  } else if (nextType === "EXPENSE" && textChanged && existing.categorySource !== "USER") {
    data.categorySource = "PENDING";
    data.aiStatus = "PENDING";
    data.aiAttempts = 0;
    data.aiRunAt = new Date();
    data.aiLastError = null;
    data.aiReason = null;
    data.aiConfidence = null;
  } else if (nextType === "INCOME" && existing.categorySource !== "USER") {
    data.categorySource = "FALLBACK";
    data.aiStatus = "DONE";
    data.aiReason = "Для дохода выбрана категория по умолчанию";
  }

  try {
    const expense = await prisma.expense.update({
      where: { id },
      data,
      include: expenseInclude,
    });
    if (data.aiStatus === "PENDING") kickAiWorker();
    return toExpenseDTO(expense);
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
      throw new NotFoundError("Операция не найдена");
    }
    throw error;
  }
}

export async function deleteExpense(
  ownerId: string,
  id: string,
): Promise<void> {
  // Receipts are independent: ON DELETE SET NULL keeps the receipt and its
  // items intact, and its status is not changed back to PENDING.
  const result = await prisma.expense.deleteMany({ where: { id, ownerId } });
  if (result.count === 0) throw new NotFoundError("Операция не найдена");
}
