import { Prisma } from "@prisma/client";

import { NotFoundError } from "@/lib/errors";
import type { ResolvedExpenseFilter } from "@/lib/filters";
import { prisma } from "@/lib/prisma";
import { ensureCategoryExists } from "@/lib/services/categories";
import type {
  CreateExpenseInput,
  UpdateExpenseInput,
} from "@/lib/validations/expense";
import type { ExpenseDTO } from "@/types";

const categorySelect = {
  id: true,
  name: true,
  color: true,
  icon: true,
} satisfies Prisma.CategorySelect;

const expenseInclude = {
  category: { select: categorySelect },
} satisfies Prisma.ExpenseInclude;

type ExpenseWithCategory = Prisma.ExpenseGetPayload<{
  include: typeof expenseInclude;
}>;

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

function toExpenseDTO(expense: ExpenseWithCategory): ExpenseDTO {
  return {
    id: expense.id,
    amount: expense.amount,
    currency: expense.currency,
    merchant: expense.merchant,
    note: expense.note,
    spentAt: expense.spentAt.toISOString(),
    categoryId: expense.categoryId,
    category: expense.category,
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

export async function getExpenseById(id: string): Promise<ExpenseDTO> {
  const expense = await prisma.expense.findUnique({
    where: { id },
    include: expenseInclude,
  });

  if (!expense) throw new NotFoundError("Расход не найден");
  return toExpenseDTO(expense);
}

export async function createExpense(input: CreateExpenseInput): Promise<ExpenseDTO> {
  await ensureCategoryExists(input.categoryId);

  const expense = await prisma.expense.create({
    data: {
      amount: input.amount,
      currency: input.currency,
      merchant: input.merchant,
      note: input.note?.trim() || null,
      spentAt: input.spentAt,
      categoryId: input.categoryId,
    },
    include: expenseInclude,
  });

  return toExpenseDTO(expense);
}

export async function updateExpense(
  id: string,
  input: UpdateExpenseInput,
): Promise<ExpenseDTO> {
  const existing = await prisma.expense.findUnique({
    where: { id },
    select: { id: true },
  });

  if (!existing) throw new NotFoundError("Расход не найден");
  if (input.categoryId) await ensureCategoryExists(input.categoryId);

  const data: Prisma.ExpenseUpdateInput = {};
  if (input.amount !== undefined) data.amount = input.amount;
  if (input.currency !== undefined) data.currency = input.currency;
  if (input.merchant !== undefined) data.merchant = input.merchant;
  if (input.note !== undefined) data.note = input.note?.trim() || null;
  if (input.spentAt !== undefined) data.spentAt = input.spentAt;
  if (input.categoryId !== undefined) {
    data.category = { connect: { id: input.categoryId } };
  }

  try {
    const expense = await prisma.expense.update({
      where: { id },
      data,
      include: expenseInclude,
    });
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
    await prisma.expense.delete({ where: { id } });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
      throw new NotFoundError("Расход не найден");
    }
    throw error;
  }
}
