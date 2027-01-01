import { createHash } from "node:crypto";

import { prisma } from "@/lib/prisma";
import { classifyExpense } from "@/lib/ai/classifier";
import { getAiConfig, isAiConfigured } from "@/lib/ai/config";
import { FOOD_CATEGORY_NAME } from "@/lib/categories/constants";
import { suggestCategoryByRules } from "@/lib/ai/rules";
import type { ClassificationInput } from "@/lib/ai/types";

const STALE_LOCK_MS = 10 * 60_000;

type WorkerGlobals = {
  __aiWorkerStarted?: boolean;
  __aiWorkerRunning?: boolean;
  __aiWorkerTimer?: ReturnType<typeof setInterval>;
};

const workerGlobals = globalThis as unknown as WorkerGlobals;

function log(message: string, meta?: Record<string, unknown>) {
  if (meta) {
    console.info(`[ai] ${message}`, meta);
  } else {
    console.info(`[ai] ${message}`);
  }
}

async function recoverStaleJobs(): Promise<void> {
  const cutoff = new Date(Date.now() - STALE_LOCK_MS);
  const result = await prisma.expense.updateMany({
    where: {
      origin: "MANUAL",
      aiStatus: "PROCESSING",
      OR: [{ aiLockedAt: { lt: cutoff } }, { aiLockedAt: null }],
    },
    data: { aiStatus: "PENDING", aiLockedAt: null, aiRunAt: new Date() },
  });
  if (result.count > 0) {
    log(`recovered ${result.count} stale classification job(s)`);
  }
}

async function loadCategories(ownerId: string) {
  const [categories, foodCategory] = await Promise.all([
    prisma.category.findMany({
      where: { ownerId, parentId: null },
      orderBy: { createdAt: "asc" },
      select: { id: true, name: true },
    }),
    prisma.category.findUnique({
      where: { ownerId_name: { ownerId, name: FOOD_CATEGORY_NAME } },
      select: { id: true },
    }),
  ]);

  const foodGroups = foodCategory
    ? await prisma.category.findMany({
        where: { ownerId, parentId: foodCategory.id },
        orderBy: { createdAt: "asc" },
        select: { id: true, name: true },
      })
    : [];

  return { categories, foodGroups };
}

async function markJobFailed(
  ownerId: string,
  expenseId: string,
  message: string,
  options: { retry: boolean; attempts: number; categorySource: string },
): Promise<void> {
  const maxAttempts = getAiConfig().maxAttempts;
  const shouldRetry = options.retry && options.attempts < maxAttempts;

  if (!shouldRetry) {
    await prisma.expense.updateMany({
      where: { id: expenseId, ownerId },
      data: {
        aiStatus: "FAILED",
        aiLockedAt: null,
        aiLastError: message,
        ...(options.categorySource === "PENDING"
          ? { categorySource: "FALLBACK" as const }
          : {}),
      },
    });
    log("classification failed permanently", { expenseId, message });
    return;
  }

  const delay = Math.min(
    30_000 * 2 ** Math.max(0, options.attempts - 1),
    30 * 60_000,
  );
  await prisma.expense.updateMany({
    where: { id: expenseId, ownerId },
    data: {
      aiStatus: "PENDING",
      aiLockedAt: null,
      aiRunAt: new Date(Date.now() + delay),
      aiLastError: message,
    },
  });
  log("classification will retry", {
    expenseId,
    attempts: options.attempts,
    delayMs: delay,
    message,
  });
}

function buildExpenseCacheKey(
  merchant: string | null,
  note: string | null,
  categories: Array<{ id: string; name: string }>,
): string {
  const text = `${merchant ?? ""} ${note ?? ""}`
    .replace(/\s+/g, " ")
    .trim()
    .toLocaleLowerCase("ru-RU");
  const fingerprint = categories
    .map((category) => `${category.id}:${category.name}`)
    .sort()
    .join("|");
  return createHash("sha256")
    .update(`expense_category|${getAiConfig().model}|${fingerprint}|${text}`)
    .digest("hex");
}

async function classifyOne(ownerId: string, expenseId: string): Promise<void> {
  const expense = await prisma.expense.findFirst({
    where: { id: expenseId, ownerId },
    select: {
      id: true,
      amount: true,
      currency: true,
      merchant: true,
      note: true,
      spentAt: true,
      type: true,
      origin: true,
      categoryId: true,
      categorySource: true,
      aiAttempts: true,
      category: { select: { name: true } },
    },
  });

  if (!expense) return;

  // Receipts are a separate domain; the finance classifier never reads or
  // mutates receipt items.
  const items: ClassificationInput["items"] = [];
  const { categories, foodGroups } = await loadCategories(ownerId);
  const mayChangeCategory =
    expense.categorySource !== "USER" &&
    expense.type === "EXPENSE" &&
    expense.origin === "MANUAL";

  if (!mayChangeCategory) {
    await prisma.expense.updateMany({
      where: { id: expense.id, ownerId },
      data: {
        aiStatus: "DONE",
        aiLockedAt: null,
        aiRunAt: new Date(),
        aiLastError: null,
        aiReason: null,
        aiConfidence: null,
      },
    });
    return;
  }

  const ruleSuggestion = suggestCategoryByRules(
    expense.merchant,
    expense.note,
    categories,
  );
  if (ruleSuggestion) {
    await prisma.expense.updateMany({
      where: { id: expense.id, ownerId },
      data: {
        categoryId: ruleSuggestion.category.id,
        categorySource: "FALLBACK",
        aiStatus: "DONE",
        aiLockedAt: null,
        aiRunAt: new Date(),
        aiLastError: null,
        aiReason: ruleSuggestion.reason,
        aiConfidence: ruleSuggestion.confidence,
      },
    });
    return;
  }

  const cacheKey = buildExpenseCacheKey(expense.merchant, expense.note, categories);
  const cached = await prisma.aiClassificationCache.findUnique({
    where: { ownerId_cacheKey: { ownerId, cacheKey } },
    select: { categoryId: true, confidence: true },
  });
  if (cached?.categoryId) {
    const cachedCategory = categories.find((category) => category.id === cached.categoryId);
    if (cachedCategory) {
      await prisma.expense.updateMany({
        where: { id: expense.id, ownerId },
        data: {
          categoryId: cachedCategory.id,
          categorySource: "AI",
          aiStatus: "DONE",
          aiLockedAt: null,
          aiRunAt: new Date(),
          aiLastError: null,
          aiReason: "Использовано сохранённое предложение ИИ",
          aiConfidence: cached.confidence,
        },
      });
      log("classification reused from cache", { expenseId });
      return;
    }
  }

  const input: ClassificationInput = {
    merchant: expense.merchant ?? "",
    note: expense.note,
    amount: expense.amount,
    currency: expense.currency,
    spentAt: expense.spentAt,
    categories,
    foodGroups,
    items,
    mayChangeCategory,
    currentCategoryName: expense.category.name,
  };

  const outcome = await classifyExpense(input);
  const result = outcome.result;
  const lowConfidence =
    result.source === "ai" &&
    result.confidence !== null &&
    result.confidence < 0.65;
  const applyCategory = Boolean(result.categoryId) && !lowConfidence;
  const finalCategoryId = applyCategory ? result.categoryId! : expense.categoryId;
  const finalCategoryName = applyCategory
    ? result.categoryName ?? expense.category.name
    : expense.category.name;

  const configured = isAiConfigured();
  const baseReason =
    result.source === "ai"
      ? result.reason
      : `${configured ? "Резервные правила" : "ИИ не настроен, резервные правила"}: ${result.reason}`;
  const reason = lowConfidence
    ? "ИИ не уверен в категории — выберите её вручную"
    : baseReason;

  await prisma.$transaction(async (tx) => {
    if (applyCategory) {
      await tx.expense.updateMany({
        where: { id: expense.id, ownerId, categorySource: { not: "USER" } },
        data: {
          categoryId: finalCategoryId,
          categorySource: result.source === "ai" ? "AI" : "FALLBACK",
        },
      });
    } else if (expense.categorySource !== "USER") {
      await tx.expense.updateMany({
        where: { id: expense.id, ownerId, categorySource: { not: "USER" } },
        data: { categorySource: "FALLBACK" },
      });
    }

    if (result.source === "ai" && applyCategory && result.categoryId) {
      await tx.aiClassificationCache.upsert({
        where: { ownerId_cacheKey: { ownerId, cacheKey } },
        update: {
          categoryId: result.categoryId,
          confidence: result.confidence,
        },
        create: {
          ownerId,
          kind: "expense_category",
          cacheKey,
          categoryId: result.categoryId,
          confidence: result.confidence,
        },
      });
    }

    const shouldRetry =
      Boolean(outcome.aiError) &&
      outcome.aiErrorRetryable &&
      expense.aiAttempts < getAiConfig().maxAttempts;

    if (outcome.aiError && shouldRetry) {
      const delay = Math.min(
        30_000 * 2 ** Math.max(0, expense.aiAttempts - 1),
        30 * 60_000,
      );
      await tx.expense.updateMany({
        where: { id: expense.id, ownerId },
        data: {
          aiStatus: "PENDING",
          aiLockedAt: null,
          aiRunAt: new Date(Date.now() + delay),
          aiLastError: outcome.aiError,
          aiReason: `${baseReason}. ИИ попробует ещё раз позже`,
          aiConfidence: result.confidence,
        },
      });
    } else {
      await tx.expense.updateMany({
        where: { id: expense.id, ownerId },
        data: {
          aiStatus: outcome.aiError ? "FAILED" : "DONE",
          aiLockedAt: null,
          aiRunAt: new Date(),
          aiLastError: outcome.aiError,
          aiReason: outcome.aiError
            ? `${baseReason}. Ошибка ИИ: ${outcome.aiError}`
            : reason,
          aiConfidence: result.confidence,
        },
      });
    }
  });

  if (result.costRub !== null) {
    log("classification done", {
      expenseId,
      source: result.source,
      model: result.model,
      costRub: result.costRub,
      finalCategory: finalCategoryName,
    });
  } else {
    log("classification done", {
      expenseId,
      source: result.source,
      category: finalCategoryName,
      lowConfidence,
    });
  }
}

/// Processes a bounded batch of due classification jobs. Safe to call from the
/// request path (it is fire-and-forget), the interval worker and tests.
export async function processDueClassifications(limit?: number): Promise<number> {
  if (workerGlobals.__aiWorkerRunning) return 0;
  workerGlobals.__aiWorkerRunning = true;

  let processed = 0;
  try {
    await recoverStaleJobs();
    const batchSize = limit ?? getAiConfig().workerBatchSize;

    for (let index = 0; index < batchSize; index += 1) {
      const due = await prisma.expense.findFirst({
        where: {
          origin: "MANUAL",
          aiStatus: "PENDING",
          aiRunAt: { lte: new Date() },
        },
        orderBy: { aiRunAt: "asc" },
        select: {
          id: true,
          ownerId: true,
          categorySource: true,
          aiAttempts: true,
        },
      });
      if (!due) break;

      const claimed = await prisma.expense.updateMany({
        where: { id: due.id, ownerId: due.ownerId, aiStatus: "PENDING" },
        data: {
          aiStatus: "PROCESSING",
          aiLockedAt: new Date(),
          aiAttempts: { increment: 1 },
        },
      });
      if (claimed.count === 0) continue;

      processed += 1;
      try {
        await classifyOne(due.ownerId, due.id);
      } catch (error) {
        const message =
          (error as Error)?.message ?? "Неизвестная ошибка классификации";
        console.error("[ai] classification crashed", { expenseId: due.id, error });
        await markJobFailed(due.ownerId, due.id, message, {
          retry: true,
          attempts: due.aiAttempts + 1,
          categorySource: due.categorySource,
        });
      }
    }
  } finally {
    workerGlobals.__aiWorkerRunning = false;
  }

  return processed;
}

export async function enqueueExpenseClassification(
  ownerId: string,
  expenseId: string,
): Promise<boolean> {
  const result = await prisma.expense.updateMany({
    where: {
      id: expenseId,
      ownerId,
      origin: "MANUAL",
      aiStatus: { not: "PROCESSING" },
    },
    data: {
      aiStatus: "PENDING",
      aiRunAt: new Date(),
      aiAttempts: 0,
      aiLockedAt: null,
      aiLastError: null,
    },
  });

  kickAiWorker();
  return result.count > 0;
}

/// Queues every expense again. The worker still refuses to overwrite categories
/// explicitly chosen by the user, so this is also safe as a global recalculation.
export async function enqueueAllExpensesForClassification(
  ownerId: string,
): Promise<number> {
  const result = await prisma.expense.updateMany({
    where: {
      ownerId,
      origin: "MANUAL",
      type: "EXPENSE",
      aiStatus: { not: "PROCESSING" },
    },
    data: {
      aiStatus: "PENDING",
      aiRunAt: new Date(),
      aiAttempts: 0,
      aiLockedAt: null,
      aiLastError: null,
    },
  });

  kickAiWorker();
  return result.count;
}

/// Runs the durable queue to completion in the background. Used by the
/// on-demand endpoint when the interval worker is disabled.
export function runClassificationQueueInBackground(): void {
  void (async () => {
    while ((await processDueClassifications(5)) > 0) {
      // Keep draining until the queue is empty or all remaining jobs are
      // scheduled for a retry in the future.
    }
  })().catch((error) => {
    console.error("[ai] manual queue drain failed", error);
  });
}

export function kickAiWorker(): void {
  if (!getAiConfig().workerEnabled) return;
  // Defer so the HTTP request can finish first; the durable aiStatus field is
  // the source of truth if the process stops before the promise runs.
  setTimeout(() => {
    void processDueClassifications(1).catch((error) => {
      console.error("[ai] background kick failed", error);
    });
  }, 0);
}

export function startAiWorker(): void {
  if (!getAiConfig().workerEnabled || workerGlobals.__aiWorkerStarted) return;
  workerGlobals.__aiWorkerStarted = true;

  const interval = getAiConfig().workerIntervalMs;
  const tick = () => {
    void processDueClassifications().catch((error) => {
      console.error("[ai] worker tick failed", error);
    });
  };

  void tick();
  const timer = setInterval(tick, interval);
  timer.unref?.();
  workerGlobals.__aiWorkerTimer = timer;
  log(
    `worker started (every ${Math.round(interval / 1000)}s, model ${getAiConfig().model}, ${
      isAiConfigured() ? "Polza.ai configured" : "rules only — POLZA_AI_API_KEY is empty"
    })`,
  );
}
