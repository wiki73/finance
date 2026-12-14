-- CreateEnum
CREATE TYPE "CategorySource" AS ENUM ('USER', 'AI', 'RECEIPT', 'PENDING', 'FALLBACK');

-- CreateEnum
CREATE TYPE "AiStatus" AS ENUM ('PENDING', 'PROCESSING', 'DONE', 'FAILED');

-- AlterTable
ALTER TABLE "categories" ADD COLUMN     "parentId" TEXT;

-- AlterTable
ALTER TABLE "expenses" ADD COLUMN     "aiAttempts" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "aiConfidence" DOUBLE PRECISION,
ADD COLUMN     "aiLastError" TEXT,
ADD COLUMN     "aiLockedAt" TIMESTAMP(3),
ADD COLUMN     "aiReason" TEXT,
ADD COLUMN     "aiRunAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "aiStatus" "AiStatus" NOT NULL DEFAULT 'DONE',
ADD COLUMN     "categorySource" "CategorySource" NOT NULL DEFAULT 'USER';

-- AlterTable
ALTER TABLE "receipt_items" ADD COLUMN     "foodGroupId" TEXT;

-- CreateIndex
CREATE INDEX "categories_parentId_idx" ON "categories"("parentId");

-- CreateIndex
CREATE INDEX "expenses_aiStatus_aiRunAt_idx" ON "expenses"("aiStatus", "aiRunAt");

-- CreateIndex
CREATE INDEX "receipt_items_foodGroupId_idx" ON "receipt_items"("foodGroupId");

-- AddForeignKey
ALTER TABLE "categories" ADD CONSTRAINT "categories_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "categories"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "receipt_items" ADD CONSTRAINT "receipt_items_foodGroupId_fkey" FOREIGN KEY ("foodGroupId") REFERENCES "categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Data migration: rename the old grocery category to «Еда» (merging if needed).
DO $$
DECLARE
  food_id TEXT;
  legacy_id TEXT;
BEGIN
  SELECT id INTO food_id FROM categories WHERE name = 'Еда';
  SELECT id INTO legacy_id FROM categories WHERE name = 'Продукты';

  IF food_id IS NULL AND legacy_id IS NOT NULL THEN
    UPDATE categories
    SET name = 'Еда', color = '#5B8C51', icon = '🛒'
    WHERE id = legacy_id;
  ELSIF food_id IS NOT NULL AND legacy_id IS NOT NULL THEN
    UPDATE expenses SET "categoryId" = food_id WHERE "categoryId" = legacy_id;
    DELETE FROM categories WHERE id = legacy_id;
  END IF;
END $$;

-- Receipt-backed expenses already have a rule-based category. Mark them as
-- receipt-derived and schedule a background AI pass so both the expense and its
-- line items get classified without touching manually categorized expenses.
UPDATE expenses e
SET "categorySource" = 'RECEIPT',
    "aiStatus" = 'PENDING',
    "aiRunAt" = (CURRENT_TIMESTAMP AT TIME ZONE 'UTC'),
    "aiAttempts" = 0
WHERE EXISTS (SELECT 1 FROM receipts r WHERE r."expenseId" = e.id);
