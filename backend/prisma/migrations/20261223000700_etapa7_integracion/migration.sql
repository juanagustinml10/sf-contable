-- No historical money is created or assigned by this migration.
DROP INDEX "Sale_motorcycleId_key";
CREATE INDEX "Sale_motorcycleId_idx" ON "Sale" ("motorcycleId");
CREATE UNIQUE INDEX "Sale_one_active_motorcycle" ON "Sale" ("motorcycleId") WHERE status <> 'CANCELLED';
ALTER TABLE "Payment" ADD COLUMN "purpose" TEXT NOT NULL DEFAULT 'COLLECTION';
ALTER TABLE "Payment" ADD COLUMN "targetInstallmentId" UUID REFERENCES "SaleInstallment"(id);
ALTER TABLE "AccountPayable" ADD COLUMN "purchaseId" UUID REFERENCES "Purchase"(id);
ALTER TABLE "Check" ADD COLUMN "payableId" UUID REFERENCES "AccountPayable"(id);
CREATE INDEX "AccountPayable_purchaseId_idx" ON "AccountPayable" ("purchaseId");
CREATE UNIQUE INDEX "FinancialMovement_payment_collection_unique" ON "FinancialMovement" ("paymentId") WHERE "paymentId" IS NOT NULL AND type IN ('SALE_COLLECTION', 'SALE_DOWN_PAYMENT', 'INSTALLMENT_COLLECTION', 'CHECK_CLEARING_IN');
CREATE TABLE "OperationReconciliation" (
  id UUID PRIMARY KEY, "sourceType" TEXT NOT NULL, "sourceId" UUID NOT NULL,
  resolution TEXT NOT NULL CHECK (resolution IN ('LINKED', 'POSTED', 'OPENING')),
  "accountId" UUID NOT NULL REFERENCES "FinancialAccount"(id),
  "movementId" UUID UNIQUE REFERENCES "FinancialMovement"(id), reason TEXT NOT NULL,
  "actorId" UUID NOT NULL REFERENCES "User"(id), "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE ("sourceType", "sourceId")
);
CREATE TRIGGER operation_reconciliation_immutable BEFORE UPDATE OR DELETE ON "OperationReconciliation" FOR EACH ROW EXECUTE FUNCTION sf_finance_immutable();
CREATE TABLE "MotorcycleCost" (
  id UUID PRIMARY KEY, "motorcycleId" UUID NOT NULL REFERENCES "Motorcycle"(id),
  description TEXT NOT NULL, amount NUMERIC(14,2) NOT NULL CHECK (amount > 0), currency "Currency" NOT NULL,
  "movementId" UUID UNIQUE REFERENCES "FinancialMovement"(id), "actorId" UUID NOT NULL REFERENCES "User"(id),
  "occurredAt" TIMESTAMP(3) NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "MotorcycleCost_motorcycleId_idx" ON "MotorcycleCost" ("motorcycleId");
CREATE TRIGGER motorcycle_cost_immutable BEFORE UPDATE OR DELETE ON "MotorcycleCost" FOR EACH ROW EXECUTE FUNCTION sf_finance_immutable();
