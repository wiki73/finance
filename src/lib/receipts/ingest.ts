import { Prisma } from "@prisma/client";

import { APP_TIMEZONE } from "@/lib/config";
import { startOfZonedDay } from "@/lib/dates";
import { prisma } from "@/lib/prisma";
import { getAccountingStartDate } from "@/lib/receipts/config";
import { RECEIPT_CATEGORY_NAMES } from "@/lib/receipts/constants";
import {
  parseReceiptEmail,
  type IncomingReceiptEmail,
  type ReceiptFiscalData,
  type ReceiptParseFailure,
} from "@/lib/receipts/parser";

export type IngestOutcome = {
  outcome: "imported" | "skipped" | "pending" | "failed";
  receiptId?: string;
  reason?: string;
};

function isUniqueConstraintError(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002"
  );
}

function hasFiscalTriple(
  fiscal: ReceiptFiscalData,
): fiscal is { fn: string; fd: string; fpd: string } {
  return Boolean(fiscal.fn && fiscal.fd && fiscal.fpd);
}

async function findExistingByFiscal(
  fiscal: ReceiptFiscalData,
): Promise<{ id: string } | null> {
  if (!hasFiscalTriple(fiscal)) return null;

  return prisma.receipt.findUnique({
    where: {
      fn_fd_fpd: {
        fn: fiscal.fn,
        fd: fiscal.fd,
        fpd: fiscal.fpd,
      },
    },
    select: { id: true },
  });
}

async function resolveReceiptCategory(categoryHint: string | null): Promise<string> {
  const preferredName = categoryHint || RECEIPT_CATEGORY_NAMES.other;

  let category = await prisma.category.findUnique({
    where: { name: preferredName },
    select: { id: true },
  });

  if (!category) {
    category = await prisma.category.findUnique({
      where: { name: RECEIPT_CATEGORY_NAMES.other },
      select: { id: true },
    });
  }

  if (!category) {
    category = await prisma.category.findFirst({
      orderBy: { createdAt: "asc" },
      select: { id: true },
    });
  }

  if (!category) {
    category = await prisma.category.upsert({
      where: { name: RECEIPT_CATEGORY_NAMES.other },
      update: {},
      create: {
        name: RECEIPT_CATEGORY_NAMES.other,
        color: "#7A837C",
        icon: "✨",
      },
      select: { id: true },
    });
  }

  return category.id;
}

async function createReviewReceipt(
  email: IncomingReceiptEmail,
  result: ReceiptParseFailure,
): Promise<IngestOutcome> {
  try {
    const receipt = await prisma.receipt.create({
      data: {
        externalMessageId: email.externalMessageId,
        senderEmail: email.senderEmail.toLowerCase(),
        subject: email.subject || null,
        receivedAt: email.receivedAt,
        rawText: result.rawText || null,
        status: result.status,
        fn: result.fiscal.fn,
        fd: result.fiscal.fd,
        fpd: result.fiscal.fpd,
        parseError: result.reason,
        items:
          result.items.length > 0
            ? {
                create: result.items.map((item, index) => ({
                  name: item.name,
                  quantity: item.quantity,
                  price: item.price,
                  total: item.total,
                  position: index,
                })),
              }
            : undefined,
      },
      select: { id: true },
    });

    return {
      outcome: result.status === "PENDING" ? "pending" : "failed",
      receiptId: receipt.id,
      reason: result.reason,
    };
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      return { outcome: "skipped", reason: "Письмо уже было обработано" };
    }
    throw error;
  }
}

export async function ingestReceiptEmail(
  email: IncomingReceiptEmail,
): Promise<IngestOutcome> {
  const accountingStart = startOfZonedDay(
    getAccountingStartDate(),
    APP_TIMEZONE,
  );

  if (email.receivedAt.getTime() < accountingStart.getTime()) {
    return {
      outcome: "skipped",
      reason: "Письмо получено до начала учёта (1 декабря 2026)",
    };
  }

  const existingMessage = await prisma.receipt.findUnique({
    where: { externalMessageId: email.externalMessageId },
    select: { id: true },
  });
  if (existingMessage) {
    return {
      outcome: "skipped",
      receiptId: existingMessage.id,
      reason: "Письмо уже импортировано",
    };
  }

  const parsed = parseReceiptEmail(email, APP_TIMEZONE);

  if (!parsed.ok) {
    if (parsed.spentAt && parsed.spentAt.getTime() < accountingStart.getTime()) {
      return {
        outcome: "skipped",
        reason: "Покупка совершена до начала учёта (1 декабря 2026)",
      };
    }

    const fiscalDuplicate = await findExistingByFiscal(parsed.fiscal);
    if (fiscalDuplicate) {
      return {
        outcome: "skipped",
        receiptId: fiscalDuplicate.id,
        reason: "Чек с такими ФН + ФД + ФПД уже есть в системе",
      };
    }

    return createReviewReceipt(email, parsed);
  }

  const receipt = parsed.receipt;

  if (receipt.spentAt.getTime() < accountingStart.getTime()) {
    return {
      outcome: "skipped",
      reason: "Покупка совершена до начала учёта (1 декабря 2026)",
    };
  }

  const fiscalDuplicate = await findExistingByFiscal(receipt.fiscal);
  if (fiscalDuplicate) {
    return {
      outcome: "skipped",
      receiptId: fiscalDuplicate.id,
      reason: "Чек с такими ФН + ФД + ФПД уже есть в системе",
    };
  }

  const categoryId = await resolveReceiptCategory(receipt.categoryHint);

  try {
    const created = await prisma.expense.create({
      data: {
        amount: receipt.total,
        currency: receipt.currency,
        merchant: receipt.merchant,
        note: null,
        spentAt: receipt.spentAt,
        categoryId,
        receipts: {
          create: {
            externalMessageId: email.externalMessageId,
            senderEmail: email.senderEmail.toLowerCase(),
            subject: email.subject || null,
            receivedAt: email.receivedAt,
            rawText: receipt.rawText,
            status: "PARSED",
            fn: receipt.fiscal.fn,
            fd: receipt.fiscal.fd,
            fpd: receipt.fiscal.fpd,
            parsedAt: new Date(),
            items: {
              create: receipt.items.map((item, index) => ({
                name: item.name,
                quantity: item.quantity,
                price: item.price,
                total: item.total,
                position: index,
              })),
            },
          },
        },
      },
      select: {
        id: true,
        receipts: { select: { id: true }, take: 1 },
      },
    });

    return {
      outcome: "imported",
      receiptId: created.receipts[0]?.id,
    };
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      return { outcome: "skipped", reason: "Чек уже был импортирован" };
    }
    throw error;
  }
}
