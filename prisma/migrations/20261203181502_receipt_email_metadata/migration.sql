-- AlterTable
ALTER TABLE "receipts" ADD COLUMN     "externalMessageId" TEXT,
ADD COLUMN     "fd" TEXT,
ADD COLUMN     "fn" TEXT,
ADD COLUMN     "fpd" TEXT,
ADD COLUMN     "parseError" TEXT,
ADD COLUMN     "parsedAt" TIMESTAMP(3),
ADD COLUMN     "receivedAt" TIMESTAMP(3),
ADD COLUMN     "senderEmail" TEXT,
ADD COLUMN     "subject" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "receipts_externalMessageId_key" ON "receipts"("externalMessageId");

-- CreateIndex
CREATE INDEX "receipts_receivedAt_idx" ON "receipts"("receivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "receipts_fn_fd_fpd_key" ON "receipts"("fn", "fd", "fpd");
