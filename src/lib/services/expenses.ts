import { Prisma } from "@prisma/client";

import { NotFoundError } from "@/lib/errors";
import type { ResolvedExpenseFilter } from "@/lib/filters";
import { prisma } from "@/lib/prisma";
import { kickAiWorker } from "@/lib/ai/worker";
import {
  ensureCategoryExists,
  getDefaultCategoryId,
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
  filter: ResolvedExpenseFilter,
): Prisma.ExpenseWhereInput {
  const spentAt: Prisma.DateTimeFilter = {};
  if (filter.from) spentAt.gte = filter.from;
  if (filter.toExclusive) spentAt.lt = filter.toExclusive;

  return {
    ...(filter.categoryId ? { categoryId: filter.categoryId } : {}),
    ...(filter.from || filter.toExclusive ? { spentAt } : {}),
  };
}

function toReceiptSummary(receipt: ReceiptSummarySource): ReceiptSummaryDTO {
  return {
    id: receipt.id,
    status: receipt.status,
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
    status: receipt.status,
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
  filter: ResolvedExpenseFilter,
  limit = 200,
): Promise<ExpenseDTO[]> {
  const expenses = await prisma.expense.findMany({
    where: buildExpenseWhere(filter),
    include: expenseInclude,
    orderBy: [{ spentAt: "desc" }, { createdAt: "desc" }],
    take: limit,
  });

  return expenses.map(toExpenseDTO);
}

export async function getExpenseById(id: string): Promise<ExpenseDetailDTO> {
  const expense = await prisma.expense.findUnique({
    where: { id },
    include: expenseDetailInclude,
  });

  if (!expense) throw new NotFoundError("Расход не найден");
  return toExpenseDetailDTO(expense);
}

export async function listAttachableExpenses(
  limit = 50,
): Promise<AttachableExpenseDTO[]> {
  const expenses = await prisma.expense.findMany({
    where: { receipts: { none: {} } },
    orderBy: [{ spentAt: "desc" }, { createdAt: "desc" }],
    take: limit,
    select: {
      id: true,
      merchant: true,
      amount: true,
      currency: true,
      spentAt: true,
    },
  });

  return expenses.map((expense) => ({
    ...expense,
    spentAt: expense.spentAt.toISOString(),
  }));
}

export async function createExpense(input: CreateExpenseInput): Promise<ExpenseDTO> {
  const hasExplicitCategory = Boolean(input.categoryId);
  const categoryId = input.categoryId ?? (await getDefaultCategoryId());
  if (hasExplicitCategory) await ensureCategoryExists(categoryId);

  const expense = await prisma.expense.create({
    data: {
      amount: input.amount,
      currency: input.currency,
      merchant: input.merchant,
      note: input.note?.trim() || null,
      spentAt: input.spentAt,
      categoryId,
      categorySource: hasExplicitCategory ? "USER" : "PENDING",
      aiStatus: hasExplicitCategory ? "DONE" : "PENDING",
      aiRunAt: new Date(),
    },
    include: expenseInclude,
  });

  // The classification itself runs in the background. The durable aiStatus
  // field keeps the job alive across restarts.
  if (!hasExplicitCategory) kickAiWorker();

  return toExpenseDTO(expense);
}

export async function updateExpense(
  id: string,
  input: UpdateExpenseInput,
): Promise<ExpenseDTO> {
  const existing = await prisma.expense.findUnique({
    where: { id },
    select: {
      id: true,
      merchant: true,
      note: true,
      categorySource: true,
      _count: { select: { receipts: true } },
    },
  });

  if (!existing) throw new NotFoundError("Расход не найден");
  if (input.categoryId) await ensureCategoryExists(input.categoryId);

  const data: Prisma.ExpenseUpdateInput = {};
  if (input.amount !== undefined) data.amount = input.amount;
  if (input.currency !== undefined) data.currency = input.currency;
  if (input.merchant !== undefined) data.merchant = input.merchant;
  if (input.note !== undefined) data.note = input.note?.trim() || null;
  if (input.spentAt !== undefined) data.spentAt = input.spentAt;

  const nextNote = input.note?.trim() || null;
  const textChanged =
    (input.merchant !== undefined && input.merchant !== existing.merchant) ||
    (input.note !== undefined && nextNote !== existing.note);
  const hasReceipt = existing._count.receipts > 0;

  if (input.categoryId !== undefined) {
    // An explicit category always wins over the AI and is never overwritten.
    data.category = { connect: { id: input.categoryId } };
    data.categorySource = "USER";
    data.aiConfidence = null;
    data.aiReason = null;
    data.aiAttempts = 0;
    data.aiLastError = null;
    data.aiLockedAt = null;
    data.aiStatus = hasReceipt ? "PENDING" : "DONE";
    data.aiRunAt = new Date();
  } else if (existing.categorySource !== "USER" && textChanged) {
    // The merchant/note changed and the user has not pinned a category, so let
    // the classifier look at the expense again.
    data.categorySource = "PENDING";
    data.aiStatus = "PENDING";
    data.aiAttempts = 0;
    data.aiRunAt = new Date();
    data.aiLastError = null;
    data.aiReason = null;
    data.aiConfidence = null;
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
      throw new NotFoundError("Расход не найден");
    }
    throw error;
  }
}

export async function deleteExpense(id: string): Promise<void> {
  try {
    await prisma.$transaction([
      prisma.receipt.updateMany({
        where: { expenseId: id },
        data: {
          expenseId: null,
          status: "PENDING",
          parsedAt: null,
          parseError:
            "Расход был удалён. Чек сохранён и ждёт ручной привязки к другому расходу",
        },
      }),
      prisma.expense.delete({ where: { id } }),
    ]);
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
      throw new NotFoundError("Расход не найден");
    }
    throw error;
  }
}
