import { Prisma } from "@prisma/client";

import { kickAiWorker } from "@/lib/ai/worker";
import { APP_TIMEZONE } from "@/lib/config";
import { startOfZonedDay } from "@/lib/dates";
import { NotFoundError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import {
  getAllowedReceiptMerchants,
  getAccountingStartDate,
  isAllowedReceiptMerchant,
} from "@/lib/receipts/config";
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
  expenseId?: string;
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
  excludeReceiptId?: string,
): Promise<{ id: string } | null> {
  if (!hasFiscalTriple(fiscal)) return null;

  return prisma.receipt.findFirst({
    where: {
      fn: fiscal.fn,
      fd: fiscal.fd,
      fpd: fiscal.fpd,
      ...(excludeReceiptId ? { id: { not: excludeReceiptId } } : {}),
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

  const allowedMerchants = getAllowedReceiptMerchants();
  const parsed = parseReceiptEmail(email, APP_TIMEZONE);

  if (!parsed.ok) {
    if (
      parsed.merchant &&
      !isAllowedReceiptMerchant(parsed.merchant, allowedMerchants)
    ) {
      return {
        outcome: "skipped",
        reason: `Магазин «${parsed.merchant}» не входит в список разрешённых`,
      };
    }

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

  if (!isAllowedReceiptMerchant(receipt.merchant, allowedMerchants)) {
    return {
      outcome: "skipped",
      reason: `Магазин «${receipt.merchant}» не входит в список разрешённых`,
    };
  }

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
        categorySource: "RECEIPT",
        aiStatus: "PENDING",
        aiRunAt: new Date(),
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

    kickAiWorker();

    return {
      outcome: "imported",
      receiptId: created.receipts[0]?.id,
      expenseId: created.id,
    };
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      return { outcome: "skipped", reason: "Чек уже был импортирован" };
    }
    throw error;
  }
}


function parsedItemsCreateData(
  items: Array<{
    name: string;
    quantity: string;
    price: number;
    total: number;
  }>,
) {
  return items.map((item, index) => ({
    name: item.name,
    quantity: item.quantity,
    price: item.price,
    total: item.total,
    position: index,
  }));
}

/**
 * Re-runs the parser against the stored email text. This is used after parser
 * fixes or for FAILED/PENDING receipts that a user wants to process again.
 */
export async function reparseReceipt(receiptId: string): Promise<IngestOutcome> {
  const existing = await prisma.receipt.findUnique({
    where: { id: receiptId },
    select: {
      id: true,
      expenseId: true,
      externalMessageId: true,
      senderEmail: true,
      subject: true,
      receivedAt: true,
      createdAt: true,
      rawText: true,
    },
  });

  if (!existing) throw new NotFoundError("Чек не найден");

  if (existing.expenseId) {
    return {
      outcome: "skipped",
      receiptId: existing.id,
      expenseId: existing.expenseId,
      reason: "Чек уже привязан к расходу",
    };
  }

  if (!existing.rawText) {
    await prisma.receipt.update({
      where: { id: receiptId },
      data: {
        status: "FAILED",
        parseError: "В сохранённом чеке нет текста для повторного разбора",
        parsedAt: null,
      },
    });
    return {
      outcome: "failed",
      receiptId,
      reason: "В сохранённом чеке нет текста для повторного разбора",
    };
  }

  const email: IncomingReceiptEmail = {
    externalMessageId:
      existing.externalMessageId ?? `reparse:${existing.id}`,
    senderEmail: existing.senderEmail ?? "",
    subject: existing.subject ?? "",
    text: existing.rawText,
    html: null,
    receivedAt: existing.receivedAt ?? existing.createdAt,
  };

  const allowedMerchants = getAllowedReceiptMerchants();
  const parsed = parseReceiptEmail(email, APP_TIMEZONE);

  if (!parsed.ok) {
    if (
      parsed.merchant &&
      !isAllowedReceiptMerchant(parsed.merchant, allowedMerchants)
    ) {
      return {
        outcome: "skipped",
        receiptId,
        reason: `Магазин «${parsed.merchant}» не входит в список разрешённых`,
      };
    }

    await prisma.receipt.update({
      where: { id: receiptId },
      data: {
        status: parsed.status,
        parseError: parsed.reason,
        parsedAt: null,
        fn: parsed.fiscal.fn,
        fd: parsed.fiscal.fd,
        fpd: parsed.fiscal.fpd,
        ...(parsed.items.length > 0
          ? {
              items: {
                deleteMany: {},
                create: parsedItemsCreateData(parsed.items),
              },
            }
          : {}),
      },
    });

    return {
      outcome: parsed.status === "PENDING" ? "pending" : "failed",
      receiptId,
      reason: parsed.reason,
    };
  }

  if (
    !isAllowedReceiptMerchant(parsed.receipt.merchant, allowedMerchants)
  ) {
    return {
      outcome: "skipped",
      receiptId,
      reason: `Магазин «${parsed.receipt.merchant}» не входит в список разрешённых`,
    };
  }

  const accountingStart = startOfZonedDay(
    getAccountingStartDate(),
    APP_TIMEZONE,
  );

  if (parsed.receipt.spentAt.getTime() < accountingStart.getTime()) {
    return {
      outcome: "skipped",
      receiptId,
      reason: "Покупка совершена до начала учёта (1 декабря 2026)",
    };
  }

  const fiscalDuplicate = await findExistingByFiscal(
    parsed.receipt.fiscal,
    receiptId,
  );
  if (fiscalDuplicate) {
    return {
      outcome: "skipped",
      receiptId,
      reason: "Другой чек с такими ФН + ФД + ФПД уже есть в системе",
    };
  }

  const categoryId = await resolveReceiptCategory(parsed.receipt.categoryHint);

  try {
    const created = await prisma.$transaction(async (tx) => {
      const expense = await tx.expense.create({
        data: {
          amount: parsed.receipt.total,
          currency: parsed.receipt.currency,
          merchant: parsed.receipt.merchant,
          note: null,
          spentAt: parsed.receipt.spentAt,
          categoryId,
          categorySource: "RECEIPT",
          aiStatus: "PENDING",
          aiRunAt: new Date(),
        },
        select: { id: true },
      });

      await tx.receipt.update({
        where: { id: receiptId },
        data: {
          expense: { connect: { id: expense.id } },
          status: "PARSED",
          parsedAt: new Date(),
          parseError: null,
          rawText: parsed.receipt.rawText,
          fn: parsed.receipt.fiscal.fn,
          fd: parsed.receipt.fiscal.fd,
          fpd: parsed.receipt.fiscal.fpd,
          items: {
            deleteMany: {},
            create: parsedItemsCreateData(parsed.receipt.items),
          },
        },
      });

      return { expenseId: expense.id };
    });

    kickAiWorker();

    return {
      outcome: "imported",
      receiptId,
      expenseId: created.expenseId,
    };
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      return {
        outcome: "skipped",
        receiptId,
        reason: "Чек с такими фискальными признаками уже импортирован",
      };
    }
    throw error;
  }
}
