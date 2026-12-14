import { prisma } from "@/lib/prisma";
import { classifyExpense } from "@/lib/ai/classifier";
import { getAiConfig, isAiConfigured } from "@/lib/ai/config";
import { FOOD_CATEGORY_NAME } from "@/lib/categories/constants";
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
      aiStatus: "PROCESSING",
      OR: [{ aiLockedAt: { lt: cutoff } }, { aiLockedAt: null }],
    },
    data: { aiStatus: "PENDING", aiLockedAt: null, aiRunAt: new Date() },
  });
  if (result.count > 0) {
    log(`recovered ${result.count} stale classification job(s)`);
  }
}

async function loadCategories() {
  const [categories, foodCategory] = await Promise.all([
    prisma.category.findMany({
      where: { parentId: null },
      orderBy: { createdAt: "asc" },
      select: { id: true, name: true },
    }),
    prisma.category.findUnique({
      where: { name: FOOD_CATEGORY_NAME },
      select: { id: true },
    }),
  ]);

  const foodGroups = foodCategory
    ? await prisma.category.findMany({
        where: { parentId: foodCategory.id },
        orderBy: { createdAt: "asc" },
        select: { id: true, name: true },
      })
    : [];

  return { categories, foodGroups };
}

async function markJobFailed(
  expenseId: string,
  message: string,
  options: { retry: boolean; attempts: number; categorySource: string },
): Promise<void> {
  const maxAttempts = getAiConfig().maxAttempts;
  const shouldRetry = options.retry && options.attempts < maxAttempts;

  if (!shouldRetry) {
    await prisma.expense.update({
      where: { id: expenseId },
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
  await prisma.expense.update({
    where: { id: expenseId },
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

async function classifyOne(expenseId: string): Promise<void> {
  const expense = await prisma.expense.findUnique({
    where: { id: expenseId },
    select: {
      id: true,
      amount: true,
      currency: true,
      merchant: true,
      note: true,
      spentAt: true,
      categoryId: true,
      categorySource: true,
      aiAttempts: true,
      category: { select: { name: true } },
      receipts: {
        orderBy: { createdAt: "desc" },
        take: 1,
        select: {
          id: true,
          items: {
            orderBy: { position: "asc" },
            select: { id: true, receiptId: true, name: true, total: true },
          },
        },
      },
    },
  });

  if (!expense) return;

  const receipt = expense.receipts[0] ?? null;
  const items = receipt?.items ?? [];
  const { categories, foodGroups } = await loadCategories();

  const mayChangeCategory = expense.categorySource !== "USER";
  const input: ClassificationInput = {
    merchant: expense.merchant,
    note: expense.note,
    amount: expense.amount,
    currency: expense.currency,
    spentAt: expense.spentAt,
    categories,
    foodGroups,
    items: items.map((item, index) => ({
      index,
      name: item.name,
      total: item.total,
    })),
    mayChangeCategory,
    currentCategoryName: expense.category.name,
  };

  if (!mayChangeCategory && items.length === 0) {
    // The user pinned a category and there are no receipt lines to sort into
    // food groups — no reason to spend a model call.
    await prisma.expense.update({
      where: { id: expense.id },
      data: {
        aiStatus: "DONE",
        aiLockedAt: null,
        aiRunAt: new Date(),
        aiLastError: null,
        aiReason: null,
        aiConfidence: null,
      },
    });
    log("classification skipped: manual category without receipt items", {
      expenseId,
    });
    return;
  }

  const outcome = await classifyExpense(input);
  const result = outcome.result;
  const finalCategoryId = result.categoryId ?? expense.categoryId;
  const finalCategoryName = result.categoryName ?? expense.category.name;
  const isFood = finalCategoryName === FOOD_CATEGORY_NAME;

  const configured = isAiConfigured();
  const baseReason =
    result.source === "ai"
      ? result.reason
      : `${configured ? "Резервные правила" : "ИИ не настроен, резервные правила"}: ${result.reason}`;

  await prisma.$transaction(async (tx) => {
    if (mayChangeCategory && result.categoryId) {
      await tx.expense.updateMany({
        where: { id: expense.id, categorySource: { not: "USER" } },
        data: {
          categoryId: finalCategoryId,
          categorySource: result.source === "ai" ? "AI" : "FALLBACK",
        },
      });
    }

    if (items.length > 0) {
      if (isFood) {
        for (const classified of result.items) {
          const item = items[classified.index];
          if (!item) continue;
          await tx.receiptItem.updateMany({
            where: { id: item.id },
            data: { foodGroupId: classified.foodGroupId },
          });
        }
      } else {
        // A non-food expense must not keep stale product groups: the food
        // analytics aggregates only what belongs to «Еда».
        await tx.receiptItem.updateMany({
          where: { receiptId: items[0].receiptId },
          data: { foodGroupId: null },
        });
      }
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
      await tx.expense.update({
        where: { id: expense.id },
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
      await tx.expense.update({
        where: { id: expense.id },
        data: {
          aiStatus: outcome.aiError ? "FAILED" : "DONE",
          aiLockedAt: null,
          aiRunAt: new Date(),
          aiLastError: outcome.aiError,
          aiReason: outcome.aiError
            ? `${baseReason}. Ошибка ИИ: ${outcome.aiError}`
            : baseReason,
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
    });
  } else {
    log("classification done", {
      expenseId,
      source: result.source,
      category: finalCategoryName,
      items: result.items.length,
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
        where: { aiStatus: "PENDING", aiRunAt: { lte: new Date() } },
        orderBy: { aiRunAt: "asc" },
        select: { id: true, categorySource: true, aiAttempts: true },
      });
      if (!due) break;

      const claimed = await prisma.expense.updateMany({
        where: { id: due.id, aiStatus: "PENDING" },
        data: {
          aiStatus: "PROCESSING",
          aiLockedAt: new Date(),
          aiAttempts: { increment: 1 },
        },
      });
      if (claimed.count === 0) continue;

      processed += 1;
      try {
        await classifyOne(due.id);
      } catch (error) {
        const message =
          (error as Error)?.message ?? "Неизвестная ошибка классификации";
        console.error("[ai] classification crashed", { expenseId: due.id, error });
        await markJobFailed(due.id, message, {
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
  expenseId: string,
): Promise<boolean> {
  const result = await prisma.expense.updateMany({
    where: { id: expenseId, aiStatus: { not: "PROCESSING" } },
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
export async function enqueueAllExpensesForClassification(): Promise<number> {
  const result = await prisma.expense.updateMany({
    where: { aiStatus: { not: "PROCESSING" } },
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
