-- Etapa 5: ventas, financiaciones, cuotas y cobranzas

ALTER TYPE "PaymentStatus" ADD VALUE IF NOT EXISTS 'PENDING_COLLECTION';

ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'SALE_CREATED';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'SALE_CANCELLED';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'PAYMENT_REGISTERED';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'PAYMENT_VOIDED';

ALTER TABLE "Sale"
  ADD COLUMN "idempotencyKey" TEXT,
  ADD COLUMN "cancelledAt" TIMESTAMP(3),
  ADD COLUMN "cancelReason" TEXT,
  ADD COLUMN "cancelledById" UUID;

CREATE UNIQUE INDEX "Sale_idempotencyKey_key" ON "Sale"("idempotencyKey");
ALTER TABLE "Sale" ADD CONSTRAINT "Sale_cancelledById_fkey" FOREIGN KEY ("cancelledById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Payment"
  ADD COLUMN "collectedAt" TIMESTAMP(3),
  ADD COLUMN "proofPath" TEXT,
  ADD COLUMN "voidedById" UUID,
  ADD COLUMN "voidedAt" TIMESTAMP(3),
  ADD COLUMN "voidReason" TEXT;

CREATE INDEX "Payment_status_idx" ON "Payment"("status");
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_voidedById_fkey" FOREIGN KEY ("voidedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Check"
  ADD COLUMN "paymentId" UUID,
  ADD COLUMN "photoPath" TEXT;

CREATE UNIQUE INDEX "Check_paymentId_key" ON "Check"("paymentId");
ALTER TABLE "Check" ADD CONSTRAINT "Check_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "Payment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Backfill: pagos confirmados existentes se consideran cobrados efectivamente.
UPDATE "Payment" SET "collectedAt" = "paidAt" WHERE "status" = 'CONFIRMED' AND "collectedAt" IS NULL;

-- Secuencias para numeración legible de ventas y recibos.
CREATE SEQUENCE IF NOT EXISTS "Sale_number_seq";
CREATE SEQUENCE IF NOT EXISTS "Payment_receipt_seq";
