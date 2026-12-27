-- CreateEnum
CREATE TYPE "TransactionType" AS ENUM ('EXPENSE', 'INCOME');

-- CreateEnum
CREATE TYPE "ExpenseOrigin" AS ENUM ('MANUAL', 'RECEIPT_IMPORTED');

-- CreateEnum
CREATE TYPE "ItemCategorySource" AS ENUM ('NONE', 'RULES', 'AI', 'USER');

-- AlterTable
ALTER TABLE "expenses" ADD COLUMN     "origin" "ExpenseOrigin" NOT NULL DEFAULT 'MANUAL',
ADD COLUMN     "type" "TransactionType" NOT NULL DEFAULT 'EXPENSE',
ALTER COLUMN "merchant" DROP NOT NULL;

-- AlterTable
ALTER TABLE "receipt_items" ADD COLUMN     "foodGroupSource" "ItemCategorySource" NOT NULL DEFAULT 'NONE';

-- AlterTable
ALTER TABLE "receipts" ADD COLUMN     "currency" VARCHAR(3) NOT NULL DEFAULT 'RUB',
ADD COLUMN     "merchant" TEXT,
ADD COLUMN     "spentAt" TIMESTAMP(3),
ADD COLUMN     "total" INTEGER;

-- CreateTable
CREATE TABLE "savings_accounts" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "amount" INTEGER NOT NULL DEFAULT 0,
    "currency" VARCHAR(3) NOT NULL DEFAULT 'RUB',
    "annualRateBps" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "savings_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "savings_snapshots" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "note" TEXT,

    CONSTRAINT "savings_snapshots_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_classification_cache" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "cacheKey" TEXT NOT NULL,
    "categoryId" TEXT,
    "foodGroupId" TEXT,
    "confidence" DOUBLE PRECISION,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ai_classification_cache_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "savings_snapshots_accountId_recordedAt_idx" ON "savings_snapshots"("accountId", "recordedAt");

-- CreateIndex
CREATE UNIQUE INDEX "ai_classification_cache_cacheKey_key" ON "ai_classification_cache"("cacheKey");

-- CreateIndex
CREATE INDEX "expenses_origin_type_spentAt_idx" ON "expenses"("origin", "type", "spentAt");

-- CreateIndex
CREATE INDEX "expenses_type_spentAt_idx" ON "expenses"("type", "spentAt");

-- CreateIndex
CREATE INDEX "receipts_spentAt_idx" ON "receipts"("spentAt");

-- AddForeignKey
ALTER TABLE "savings_snapshots" ADD CONSTRAINT "savings_snapshots_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "savings_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- Forward-only data backfill. No existing rows are deleted.
-- ---------------------------------------------------------------------------

-- Existing receipts previously depended on their linked expense for merchant,
-- total and purchase time. Copy those values onto the receipt itself.
UPDATE "receipts" r
SET
  "merchant" = COALESCE(r."merchant", e."merchant"),
  "total" = COALESCE(r."total", e."amount"),
  "currency" = COALESCE(NULLIF(r."currency", ''), e."currency"),
  "spentAt" = COALESCE(r."spentAt", e."spentAt")
FROM "expenses" e
WHERE r."expenseId" = e."id";

-- Fallback for receipts without a linked expense or incomplete fields.
UPDATE "receipts" r
SET "total" = sub."sum_total"
FROM (
  SELECT "receiptId", SUM("total")::INTEGER AS "sum_total"
  FROM "receipt_items"
  GROUP BY "receiptId"
) sub
WHERE r."id" = sub."receiptId" AND r."total" IS NULL;

UPDATE "receipts"
SET "spentAt" = COALESCE("spentAt", "receivedAt", "createdAt")
WHERE "spentAt" IS NULL;

-- Existing receipt-imported expenses were created automatically. Keep the rows
-- for data preservation but hide them from finance analytics until the user
-- explicitly transfers the receipt to finance. Expenses explicitly categorized
-- by the user (categorySource = USER) remain manual finance operations.
UPDATE "expenses" e
SET "origin" = 'RECEIPT_IMPORTED'
WHERE EXISTS (
  SELECT 1 FROM "receipts" r WHERE r."expenseId" = e."id"
)
AND e."categorySource" <> 'USER';

-- Items that already had a product group were classified by the old rules/AI.
UPDATE "receipt_items"
SET "foodGroupSource" = 'AI'
WHERE "foodGroupId" IS NOT NULL;
