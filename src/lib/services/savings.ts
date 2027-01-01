import { Prisma } from "@prisma/client";

import { NotFoundError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import type {
  CreateSavingsAccountInput,
  UpdateSavingsAccountInput,
} from "@/lib/validations/savings";
import type {
  SavingsAccountDTO,
  SavingsHistoryPointDTO,
  SavingsSummaryDTO,
} from "@/types";

export function calculateSavingsForecast(
  amount: number,
  annualRateBps: number | null | undefined,
): { monthlyIncome: number; annualIncome: number } {
  if (!annualRateBps || annualRateBps <= 0 || amount <= 0) {
    return { monthlyIncome: 0, annualIncome: 0 };
  }
  const annualIncome = Math.round((amount * annualRateBps) / 10_000);
  const monthlyIncome = Math.round(annualIncome / 12);
  return { monthlyIncome, annualIncome };
}

const accountInclude = {
  snapshots: {
    orderBy: { recordedAt: "desc" as const },
    take: 2,
    select: { amount: true, recordedAt: true },
  },
} satisfies Prisma.SavingsAccountInclude;

type AccountWithSnapshots = Prisma.SavingsAccountGetPayload<{
  include: typeof accountInclude;
}>;

function toAccountDTO(account: AccountWithSnapshots): SavingsAccountDTO {
  const forecast = calculateSavingsForecast(account.amount, account.annualRateBps);
  const previousSnapshot = account.snapshots[1];
  const previousAmount = previousSnapshot ? previousSnapshot.amount : null;

  return {
    id: account.id,
    name: account.name,
    amount: account.amount,
    currency: account.currency,
    annualRateBps: account.annualRateBps,
    estimatedMonthlyIncome: forecast.monthlyIncome,
    estimatedAnnualIncome: forecast.annualIncome,
    previousAmount,
    changeAmount: previousAmount === null ? null : account.amount - previousAmount,
    createdAt: account.createdAt.toISOString(),
    updatedAt: account.updatedAt.toISOString(),
  };
}

export async function listSavingsAccounts(
  ownerId: string,
): Promise<SavingsAccountDTO[]> {
  const accounts = await prisma.savingsAccount.findMany({
    where: { ownerId },
    orderBy: [{ createdAt: "asc" }, { name: "asc" }],
    include: accountInclude,
  });
  return accounts.map(toAccountDTO);
}

export async function getSavingsAccount(
  ownerId: string,
  id: string,
): Promise<SavingsAccountDTO> {
  const account = await prisma.savingsAccount.findFirst({
    where: { id, ownerId },
    include: accountInclude,
  });
  if (!account) throw new NotFoundError("Счёт не найден");
  return toAccountDTO(account);
}

export async function getSavingsSummary(
  ownerId: string,
): Promise<SavingsSummaryDTO> {
  const [accounts, snapshots] = await Promise.all([
    listSavingsAccounts(ownerId),
    prisma.savingsSnapshot.findMany({
      where: { account: { ownerId } },
      orderBy: [{ recordedAt: "asc" }, { id: "asc" }],
      select: { accountId: true, amount: true, recordedAt: true },
    }),
  ]);

  const total = accounts.reduce((sum, account) => sum + account.amount, 0);
  const estimatedMonthlyIncome = accounts.reduce(
    (sum, account) => sum + account.estimatedMonthlyIncome,
    0,
  );
  const estimatedAnnualIncome = accounts.reduce(
    (sum, account) => sum + account.estimatedAnnualIncome,
    0,
  );

  // Replay account snapshots chronologically to reconstruct total savings
  // history. Each event replaces that account's value at its point in time.
  const running = new Map<string, number>();
  const history: SavingsHistoryPointDTO[] = [];
  for (const snapshot of snapshots) {
    running.set(snapshot.accountId, snapshot.amount);
    const runningTotal = Array.from(running.values()).reduce(
      (sum, amount) => sum + amount,
      0,
    );
    history.push({
      recordedAt: snapshot.recordedAt.toISOString(),
      total: runningTotal,
    });
  }

  const previousTotal =
    history.length >= 2 ? history[history.length - 2].total : null;

  return {
    total,
    estimatedMonthlyIncome,
    estimatedAnnualIncome,
    accountCount: accounts.length,
    previousTotal,
    changeAmount: previousTotal === null ? null : total - previousTotal,
    history: history.slice(-24),
  };
}

export async function createSavingsAccount(
  ownerId: string,
  input: CreateSavingsAccountInput,
): Promise<SavingsAccountDTO> {
  const account = await prisma.$transaction(async (tx) => {
    const created = await tx.savingsAccount.create({
      data: {
        ownerId,
        name: input.name,
        amount: input.amount,
        currency: input.currency,
        annualRateBps: input.annualRateBps ?? null,
      },
      select: { id: true },
    });

    await tx.savingsSnapshot.create({
      data: {
        accountId: created.id,
        amount: input.amount,
        note: "Начальный остаток",
      },
    });

    return tx.savingsAccount.findUniqueOrThrow({
      where: { id: created.id },
      include: accountInclude,
    });
  });

  return toAccountDTO(account);
}

export async function updateSavingsAccount(
  ownerId: string,
  id: string,
  input: UpdateSavingsAccountInput,
): Promise<SavingsAccountDTO> {
  const existing = await prisma.savingsAccount.findFirst({
    where: { id, ownerId },
    select: { id: true, amount: true },
  });
  if (!existing) throw new NotFoundError("Счёт не найден");

  const account = await prisma.$transaction(async (tx) => {
    await tx.savingsAccount.update({
      where: { id },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.amount !== undefined ? { amount: input.amount } : {}),
        ...(input.currency !== undefined ? { currency: input.currency } : {}),
        ...(input.annualRateBps !== undefined
          ? { annualRateBps: input.annualRateBps }
          : {}),
      },
    });

    if (input.amount !== undefined && input.amount !== existing.amount) {
      await tx.savingsSnapshot.create({
        data: {
          accountId: id,
          amount: input.amount,
          note: "Обновление остатка",
        },
      });
    }

    return tx.savingsAccount.findUniqueOrThrow({
      where: { id },
      include: accountInclude,
    });
  });

  return toAccountDTO(account);
}

export async function deleteSavingsAccount(
  ownerId: string,
  id: string,
): Promise<void> {
  const result = await prisma.savingsAccount.deleteMany({
    where: { id, ownerId },
  });
  if (result.count === 0) throw new NotFoundError("Счёт не найден");
}
