-- Per-SSO-account ownership. Existing rows belong to the instance owner.
ALTER TABLE "categories" ADD COLUMN "ownerId" TEXT;
ALTER TABLE "expenses" ADD COLUMN "ownerId" TEXT;
ALTER TABLE "receipts" ADD COLUMN "ownerId" TEXT;
ALTER TABLE "savings_accounts" ADD COLUMN "ownerId" TEXT;
ALTER TABLE "ai_classification_cache" ADD COLUMN "ownerId" TEXT;

UPDATE "categories" SET "ownerId" = 'Id1wBaVPx8HaCj56GYUMaq2V6pyUqGWU' WHERE "ownerId" IS NULL;
UPDATE "expenses" SET "ownerId" = 'Id1wBaVPx8HaCj56GYUMaq2V6pyUqGWU' WHERE "ownerId" IS NULL;
UPDATE "receipts" SET "ownerId" = 'Id1wBaVPx8HaCj56GYUMaq2V6pyUqGWU' WHERE "ownerId" IS NULL;
UPDATE "savings_accounts" SET "ownerId" = 'Id1wBaVPx8HaCj56GYUMaq2V6pyUqGWU' WHERE "ownerId" IS NULL;
UPDATE "ai_classification_cache" SET "ownerId" = 'Id1wBaVPx8HaCj56GYUMaq2V6pyUqGWU' WHERE "ownerId" IS NULL;

ALTER TABLE "categories" ALTER COLUMN "ownerId" SET NOT NULL;
ALTER TABLE "expenses" ALTER COLUMN "ownerId" SET NOT NULL;
ALTER TABLE "receipts" ALTER COLUMN "ownerId" SET NOT NULL;
ALTER TABLE "savings_accounts" ALTER COLUMN "ownerId" SET NOT NULL;
ALTER TABLE "ai_classification_cache" ALTER COLUMN "ownerId" SET NOT NULL;

DROP INDEX "categories_name_key";
DROP INDEX "categories_parentId_idx";
CREATE UNIQUE INDEX "categories_ownerId_name_key" ON "categories"("ownerId", "name");
CREATE INDEX "categories_ownerId_parentId_idx" ON "categories"("ownerId", "parentId");

DROP INDEX "expenses_spentAt_idx";
DROP INDEX "expenses_categoryId_spentAt_idx";
DROP INDEX "expenses_aiStatus_aiRunAt_idx";
DROP INDEX "expenses_origin_type_spentAt_idx";
DROP INDEX "expenses_type_spentAt_idx";
CREATE INDEX "expenses_ownerId_spentAt_idx" ON "expenses"("ownerId", "spentAt");
CREATE INDEX "expenses_ownerId_categoryId_spentAt_idx" ON "expenses"("ownerId", "categoryId", "spentAt");
CREATE INDEX "expenses_ownerId_aiStatus_aiRunAt_idx" ON "expenses"("ownerId", "aiStatus", "aiRunAt");
CREATE INDEX "expenses_ownerId_origin_type_spentAt_idx" ON "expenses"("ownerId", "origin", type, "spentAt");
CREATE INDEX "expenses_ownerId_type_spentAt_idx" ON "expenses"("ownerId", type, "spentAt");

DROP INDEX "receipts_externalMessageId_key";
DROP INDEX "receipts_fn_fd_fpd_key";
DROP INDEX "receipts_expenseId_idx";
DROP INDEX "receipts_status_idx";
DROP INDEX "receipts_receivedAt_idx";
DROP INDEX "receipts_spentAt_idx";
CREATE UNIQUE INDEX "receipts_ownerId_externalMessageId_key" ON "receipts"("ownerId", "externalMessageId");
CREATE UNIQUE INDEX "receipts_ownerId_fn_fd_fpd_key" ON "receipts"("ownerId", fn, fd, fpd);
CREATE INDEX "receipts_ownerId_expenseId_idx" ON "receipts"("ownerId", "expenseId");
CREATE INDEX "receipts_ownerId_status_idx" ON "receipts"("ownerId", status);
CREATE INDEX "receipts_ownerId_receivedAt_idx" ON "receipts"("ownerId", "receivedAt");
CREATE INDEX "receipts_ownerId_spentAt_idx" ON "receipts"("ownerId", "spentAt");

CREATE INDEX "savings_accounts_ownerId_idx" ON "savings_accounts"("ownerId");

DROP INDEX "ai_classification_cache_cacheKey_key";
CREATE UNIQUE INDEX "ai_classification_cache_ownerId_cacheKey_key" ON "ai_classification_cache"("ownerId", "cacheKey");
