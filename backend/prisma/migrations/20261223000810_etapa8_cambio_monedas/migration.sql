-- Etapa 8: extensión de ExchangeOperation, piernas de liquidación y vínculo con cheques.
-- No crea cuentas, saldos, movimientos ni resuelve conciliaciones pendientes.

ALTER TABLE "ExchangeOperation"
  ADD COLUMN "kind" "ExchangeKind" NOT NULL DEFAULT 'THIRD_PARTY',
  ADD COLUMN "commissionCurrency" "Currency",
  ADD COLUMN "commissionAccountId" UUID,
  ADD COLUMN "referenceRate" DECIMAL(14,6),
  ADD COLUMN "settlementStatus" "ExchangeSettlementStatus" NOT NULL DEFAULT 'COMPLETED',
  ADD COLUMN "counterpartyName" TEXT,
  ADD COLUMN "proofPath" TEXT,
  ADD COLUMN "idempotencyKey" TEXT UNIQUE,
  ADD COLUMN "voidedAt" TIMESTAMP(3),
  ADD COLUMN "voidedById" UUID,
  ADD COLUMN "voidReason" TEXT,
  ADD COLUMN "createdById" UUID;

ALTER TABLE "ExchangeOperation" ADD CONSTRAINT "ExchangeOperation_commissionAccountId_fkey" FOREIGN KEY ("commissionAccountId") REFERENCES "FinancialAccount"(id) ON UPDATE CASCADE ON DELETE SET NULL;
ALTER TABLE "ExchangeOperation" ADD CONSTRAINT "ExchangeOperation_voidedById_fkey" FOREIGN KEY ("voidedById") REFERENCES "User"(id) ON UPDATE CASCADE ON DELETE SET NULL;
ALTER TABLE "ExchangeOperation" ADD CONSTRAINT "ExchangeOperation_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"(id) ON UPDATE CASCADE ON DELETE SET NULL;
CREATE INDEX "ExchangeOperation_settlementStatus_occurredAt_idx" ON "ExchangeOperation"("settlementStatus", "occurredAt");

CREATE TABLE "ExchangeLeg" (
  "id" UUID NOT NULL,
  "exchangeId" UUID NOT NULL,
  "direction" "MovementDirection" NOT NULL,
  "accountId" UUID NOT NULL,
  "currency" "Currency" NOT NULL,
  "amount" DECIMAL(14,2) NOT NULL CHECK ("amount" > 0),
  "status" "ExchangeLegStatus" NOT NULL DEFAULT 'PENDING',
  "checkId" UUID UNIQUE,
  "movementId" UUID UNIQUE,
  "releasedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ExchangeLeg_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "ExchangeLeg" ADD CONSTRAINT "ExchangeLeg_exchangeId_fkey" FOREIGN KEY ("exchangeId") REFERENCES "ExchangeOperation"(id) ON UPDATE CASCADE ON DELETE RESTRICT;
ALTER TABLE "ExchangeLeg" ADD CONSTRAINT "ExchangeLeg_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "FinancialAccount"(id) ON UPDATE CASCADE ON DELETE RESTRICT;
ALTER TABLE "ExchangeLeg" ADD CONSTRAINT "ExchangeLeg_checkId_fkey" FOREIGN KEY ("checkId") REFERENCES "Check"(id) ON UPDATE CASCADE ON DELETE SET NULL;
ALTER TABLE "ExchangeLeg" ADD CONSTRAINT "ExchangeLeg_movementId_fkey" FOREIGN KEY ("movementId") REFERENCES "FinancialMovement"(id) ON UPDATE CASCADE ON DELETE SET NULL;
CREATE INDEX "ExchangeLeg_exchangeId_idx" ON "ExchangeLeg"("exchangeId");

ALTER TABLE "Check" ADD COLUMN "exchangeId" UUID REFERENCES "ExchangeOperation"(id) ON UPDATE CASCADE ON DELETE SET NULL;
CREATE INDEX "Check_exchangeId_idx" ON "Check"("exchangeId");
CREATE INDEX "FinancialMovement_exchangeId_idx" ON "FinancialMovement"("exchangeId");

-- Core exchange terms are immutable. Only settlement lifecycle fields may advance.
CREATE OR REPLACE FUNCTION sf_exchange_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Una operación cambiaria no se elimina; registrá una reversión auditada';
  END IF;
  IF NEW."fromAmount" <> OLD."fromAmount" OR NEW."toAmount" <> OLD."toAmount"
     OR NEW."exchangeRate" <> OLD."exchangeRate" OR NEW."referenceRate" IS DISTINCT FROM OLD."referenceRate"
     OR NEW."feeAmount" <> OLD."feeAmount" OR NEW."commissionCurrency" IS DISTINCT FROM OLD."commissionCurrency"
     OR NEW."fromCurrency" <> OLD."fromCurrency" OR NEW."toCurrency" <> OLD."toCurrency"
     OR NEW."kind" <> OLD."kind" OR NEW."occurredAt" <> OLD."occurredAt"
     OR NEW."idempotencyKey" IS DISTINCT FROM OLD."idempotencyKey"
     OR NEW."createdById" IS DISTINCT FROM OLD."createdById" THEN
    RAISE EXCEPTION 'Los importes, monedas, cotización y fecha de una operación cambiaria no se modifican; registrá una reversión';
  END IF;
  RETURN NEW;
END; $$;

CREATE TRIGGER exchange_operation_immutable BEFORE UPDATE OR DELETE ON "ExchangeOperation" FOR EACH ROW EXECUTE FUNCTION sf_exchange_immutable();

CREATE OR REPLACE FUNCTION sf_exchange_leg_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Las piernas de una operación cambiaria no se eliminan';
  END IF;
  IF NEW."exchangeId" <> OLD."exchangeId" OR NEW."direction" <> OLD."direction"
     OR NEW."accountId" <> OLD."accountId" OR NEW."currency" <> OLD."currency"
     OR NEW."amount" <> OLD."amount" OR NEW."checkId" IS DISTINCT FROM OLD."checkId" THEN
    RAISE EXCEPTION 'Las condiciones de una pierna cambiaria son inalterables';
  END IF;
  RETURN NEW;
END; $$;

CREATE TRIGGER exchange_leg_immutable BEFORE UPDATE OR DELETE ON "ExchangeLeg" FOR EACH ROW EXECUTE FUNCTION sf_exchange_leg_immutable();
