import { Prisma } from "@prisma/client";

import { ConflictError, NotFoundError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { enqueueExpenseClassification } from "@/lib/ai/worker";
import type {
  ProblemReceiptDTO,
  ReceiptDetailDTO,
  ReceiptOverview,
  ReceiptStatus,
  ReceiptSummaryDTO,
} from "@/types";

const receiptSummarySelect = {
  id: true,
  status: true,
  subject: true,
  senderEmail: true,
  receivedAt: true,
  parsedAt: true,
  fn: true,
  fd: true,
  fpd: true,
  parseError: true,
  createdAt: true,
  _count: { select: { items: true } },
} satisfies Prisma.ReceiptSelect;

type ReceiptSummarySource = Prisma.ReceiptGetPayload<{
  select: typeof receiptSummarySelect;
}>;

function toProblemReceiptDTO(receipt: ReceiptSummarySource): ProblemReceiptDTO {
  return {
    id: receipt.id,
    status: receipt.status,
    subject: receipt.subject,
    senderEmail: receipt.senderEmail,
    receivedAt: receipt.receivedAt?.toISOString() ?? null,
    parsedAt: receipt.parsedAt?.toISOString() ?? null,
    fn: receipt.fn,
    fd: receipt.fd,
    fpd: receipt.fpd,
    parseError: receipt.parseError,
    createdAt: receipt.createdAt.toISOString(),
    itemCount: receipt._count.items,
  };
}

export async function listProblemReceipts(limit = 20): Promise<ProblemReceiptDTO[]> {
  const receipts = await prisma.receipt.findMany({
    where: { status: { in: ["PENDING", "FAILED"] } },
    orderBy: [{ receivedAt: "desc" }, { createdAt: "desc" }],
    take: limit,
    select: receiptSummarySelect,
  });

  return receipts.map(toProblemReceiptDTO);
}


export async function getReceiptOverview(): Promise<ReceiptOverview> {
  const [grouped, latestParsed] = await Promise.all([
    prisma.receipt.groupBy({
      by: ["status"],
      _count: { _all: true },
    }),
    prisma.receipt.findFirst({
      where: {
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

export async function getReceiptDetail(id: string): Promise<ReceiptDetailDTO> {
  const receipt = await prisma.receipt.findUnique({
    where: { id },
    include: {
      items: {
        orderBy: { position: "asc" },
        select: {
          id: true,
          name: true,
          quantity: true,
          price: true,
          total: true,
          foodGroup: {
            select: { id: true, name: true, color: true, icon: true },
          },
        },
      },
    },
  });

  if (!receipt) throw new NotFoundError("Чек не найден");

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

export async function attachReceiptToExpense(
  receiptId: string,
  expenseId: string,
): Promise<ReceiptSummaryDTO> {
  const receipt = await prisma.receipt.findUnique({
    where: { id: receiptId },
    select: { id: true, expenseId: true, status: true },
  });

  if (!receipt) throw new NotFoundError("Чек не найден");

  if (receipt.expenseId && receipt.expenseId !== expenseId) {
    throw new ConflictError("Чек уже привязан к другому расходу");
  }

  const expense = await prisma.expense.findUnique({
    where: { id: expenseId },
    select: { id: true },
  });
  if (!expense) throw new NotFoundError("Расход не найден");

  if (receipt.status === "PARSED" && receipt.expenseId === expenseId) {
    const existing = await prisma.receipt.findUniqueOrThrow({
      where: { id: receiptId },
      select: {
        id: true,
        status: true,
        subject: true,
        senderEmail: true,
        receivedAt: true,
        parsedAt: true,
        _count: { select: { items: true } },
      },
    });
    return {
      id: existing.id,
      status: existing.status,
      subject: existing.subject,
      senderEmail: existing.senderEmail,
      receivedAt: existing.receivedAt?.toISOString() ?? null,
      parsedAt: existing.parsedAt?.toISOString() ?? null,
      itemCount: existing._count.items,
    };
  }

  const updated = await prisma.receipt.update({
    where: { id: receiptId },
    data: {
      expense: { connect: { id: expenseId } },
      status: "PARSED",
      parsedAt: new Date(),
      parseError: null,
    },
    select: {
      id: true,
      status: true,
      subject: true,
      senderEmail: true,
      receivedAt: true,
      parsedAt: true,
      _count: { select: { items: true } },
    },
  });

  void enqueueExpenseClassification(expenseId).catch((error) => {
    console.error("Failed to enqueue receipt expense classification", error);
  });

  return {
    id: updated.id,
    status: updated.status,
    subject: updated.subject,
    senderEmail: updated.senderEmail,
    receivedAt: updated.receivedAt?.toISOString() ?? null,
    parsedAt: updated.parsedAt?.toISOString() ?? null,
    itemCount: updated._count.items,
  };
}
