import { Prisma } from "@prisma/client";

import { APP_TIMEZONE } from "@/lib/config";
import { startOfZonedDay } from "@/lib/dates";
import { NotFoundError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import {
  getAllowedReceiptMerchants,
  getAccountingStartDate,
  isAllowedReceiptMerchant,
} from "@/lib/receipts/config";
import {
  parseReceiptEmail,
  type IncomingReceiptEmail,
  type ParsedReceiptItem,
  type ReceiptFiscalData,
} from "@/lib/receipts/parser";
import { matchFoodGroupForItem } from "@/lib/ai/rules";
import { listFoodGroups } from "@/lib/services/categories";
import { queueReceiptItemClassification } from "@/lib/services/receipts";
import type { CategoryDTO } from "@/types";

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
  ownerId: string,
  fiscal: ReceiptFiscalData,
  excludeReceiptId?: string,
): Promise<{ id: string } | null> {
  if (!hasFiscalTriple(fiscal)) return null;

  return prisma.receipt.findFirst({
    where: {
      ownerId,
      fn: fiscal.fn,
      fd: fiscal.fd,
      fpd: fiscal.fpd,
      ...(excludeReceiptId ? { id: { not: excludeReceiptId } } : {}),
    },
    select: { id: true },
  });
}

function parsedItemsCreateData(
  items: ParsedReceiptItem[],
  foodGroups: CategoryDTO[],
) {
  return items.map((item, index) => {
    const group = matchFoodGroupForItem(item.name, foodGroups);
    return {
      name: item.name,
      quantity: item.quantity,
      price: item.price,
      total: item.total,
      position: index,
      foodGroupId: group?.id ?? null,
      foodGroupSource: group ? ("RULES" as const) : ("NONE" as const),
    };
  });
}

async function loadFoodGroups(ownerId: string): Promise<CategoryDTO[]> {
  try {
    return await listFoodGroups(ownerId);
  } catch (error) {
    console.error("Failed to load product groups for receipt import", error);
    return [];
  }
}

async function createReviewReceipt(
  ownerId: string,
  email: IncomingReceiptEmail,
  result: {
    status: "PENDING" | "FAILED";
    reason: string;
    rawText: string;
    fiscal: ReceiptFiscalData;
    items: ParsedReceiptItem[];
    merchant: string | null;
    total: number | null;
    spentAt: Date | null;
  },
  foodGroups: CategoryDTO[],
): Promise<IngestOutcome> {
  try {
    const receipt = await prisma.receipt.create({
      data: {
        ownerId,
        externalMessageId: email.externalMessageId,
        senderEmail: email.senderEmail.toLowerCase(),
        subject: email.subject || null,
        merchant: result.merchant,
        total: result.total,
        currency: "RUB",
        spentAt: result.spentAt,
        receivedAt: email.receivedAt,
        rawText: result.rawText || null,
        status: result.status,
        fn: result.fiscal.fn,
        fd: result.fiscal.fd,
        fpd: result.fiscal.fpd,
        parseError: result.reason,
        items:
          result.items.length > 0
            ? { create: parsedItemsCreateData(result.items, foodGroups) }
            : undefined,
      },
      select: { id: true },
    });

    if (result.items.some((item) => !matchFoodGroupForItem(item.name, foodGroups))) {
      queueReceiptItemClassification(ownerId, receipt.id);
    }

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

/// Imports an email as an independent Receipt with its own parsed fields and
/// items. It intentionally never creates or modifies an Expense.
export async function ingestReceiptEmail(
  ownerId: string,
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

  const existingMessage = await prisma.receipt.findFirst({
    where: { ownerId, externalMessageId: email.externalMessageId },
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
  const foodGroups = await loadFoodGroups(ownerId);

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

    const fiscalDuplicate = await findExistingByFiscal(ownerId, parsed.fiscal);
    if (fiscalDuplicate) {
      return {
        outcome: "skipped",
        receiptId: fiscalDuplicate.id,
        reason: "Чек с такими ФН + ФД + ФПД уже есть в системе",
      };
    }

    return createReviewReceipt(ownerId, email, parsed, foodGroups);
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

  const fiscalDuplicate = await findExistingByFiscal(ownerId, receipt.fiscal);
  if (fiscalDuplicate) {
    return {
      outcome: "skipped",
      receiptId: fiscalDuplicate.id,
      reason: "Чек с такими ФН + ФД + ФПД уже есть в системе",
    };
  }

  try {
    const created = await prisma.receipt.create({
      data: {
        ownerId,
        externalMessageId: email.externalMessageId,
        senderEmail: email.senderEmail.toLowerCase(),
        subject: email.subject || null,
        merchant: receipt.merchant,
        total: receipt.total,
        currency: receipt.currency,
        spentAt: receipt.spentAt,
        receivedAt: email.receivedAt,
        rawText: receipt.rawText,
        status: "PARSED",
        fn: receipt.fiscal.fn,
        fd: receipt.fiscal.fd,
        fpd: receipt.fiscal.fpd,
        parsedAt: new Date(),
        items: {
          create: parsedItemsCreateData(receipt.items, foodGroups),
        },
      },
      select: { id: true },
    });

    // Optional, budget-aware background pass for items that local rules could
    // not classify. It never blocks the import.
    queueReceiptItemClassification(ownerId, created.id);

    return {
      outcome: "imported",
      receiptId: created.id,
    };
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      return { outcome: "skipped", reason: "Чек уже был импортирован" };
    }
    throw error;
  }
}

/**
 * Re-runs the parser against the stored email text. This is used after parser
 * fixes or for FAILED/PENDING receipts that a user wants to process again.
 */
export async function reparseReceipt(
  ownerId: string,
  receiptId: string,
): Promise<IngestOutcome> {
  const existing = await prisma.receipt.findFirst({
    where: { id: receiptId, ownerId },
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
      reason: "Чек уже связан с финансовой операцией",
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
    externalMessageId: existing.externalMessageId ?? `reparse:${existing.id}`,
    senderEmail: existing.senderEmail ?? "",
    subject: existing.subject ?? "",
    text: existing.rawText,
    html: null,
    receivedAt: existing.receivedAt ?? existing.createdAt,
  };

  const allowedMerchants = getAllowedReceiptMerchants();
  const parsed = parseReceiptEmail(email, APP_TIMEZONE);
  const foodGroups = await loadFoodGroups(ownerId);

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
        merchant: parsed.merchant,
        total: parsed.total,
        spentAt: parsed.spentAt,
        fn: parsed.fiscal.fn,
        fd: parsed.fiscal.fd,
        fpd: parsed.fiscal.fpd,
        ...(parsed.items.length > 0
          ? {
              items: {
                deleteMany: {},
                create: parsedItemsCreateData(parsed.items, foodGroups),
              },
            }
          : {}),
      },
    });

    if (parsed.items.length > 0) {
      queueReceiptItemClassification(ownerId, receiptId);
    }

    return {
      outcome: parsed.status === "PENDING" ? "pending" : "failed",
      receiptId,
      reason: parsed.reason,
    };
  }

  if (!isAllowedReceiptMerchant(parsed.receipt.merchant, allowedMerchants)) {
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
    ownerId,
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

  try {
    await prisma.receipt.update({
      where: { id: receiptId },
      data: {
        status: "PARSED",
        parsedAt: new Date(),
        parseError: null,
        merchant: parsed.receipt.merchant,
        total: parsed.receipt.total,
        currency: parsed.receipt.currency,
        spentAt: parsed.receipt.spentAt,
        rawText: parsed.receipt.rawText,
        fn: parsed.receipt.fiscal.fn,
        fd: parsed.receipt.fiscal.fd,
        fpd: parsed.receipt.fiscal.fpd,
        items: {
          deleteMany: {},
          create: parsedItemsCreateData(parsed.receipt.items, foodGroups),
        },
      },
    });

    queueReceiptItemClassification(ownerId, receiptId);

    return {
      outcome: "imported",
      receiptId,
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
