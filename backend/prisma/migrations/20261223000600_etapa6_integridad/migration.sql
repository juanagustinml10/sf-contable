ALTER TABLE "FinancialMovement" ADD COLUMN "paymentMethod" TEXT;
ALTER TABLE "AccountPayable" ADD COLUMN "creditorPhone" TEXT;

CREATE TABLE "FinancialOperation" (
  "key" TEXT PRIMARY KEY,
  "actorId" UUID NOT NULL,
  "operation" TEXT NOT NULL,
  "requestHash" TEXT NOT NULL,
  "result" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Confirmed ledger entries are append-only. Reversal is a new linked entry.
CREATE FUNCTION sf_finance_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Financial history is immutable; append an audited reversal instead';
END $$;
CREATE TRIGGER financial_movement_immutable BEFORE UPDATE OR DELETE ON "FinancialMovement"
  FOR EACH ROW EXECUTE FUNCTION sf_finance_immutable();
CREATE TRIGGER financial_operation_immutable BEFORE UPDATE OR DELETE ON "FinancialOperation"
  FOR EACH ROW EXECUTE FUNCTION sf_finance_immutable();

-- New entries must respect the currency and positive Decimal amount even outside HTTP.
CREATE FUNCTION sf_finance_validate_entry() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE account_currency "Currency";
BEGIN
  SELECT currency INTO account_currency FROM "FinancialAccount" WHERE id = NEW."accountId" FOR UPDATE;
  IF NEW.amount < 0 OR (NEW.amount = 0 AND NEW.type::text <> 'OPENING_BALANCE') THEN
    RAISE EXCEPTION 'Invalid financial amount';
  END IF;
  IF NEW.currency IS DISTINCT FROM account_currency THEN RAISE EXCEPTION 'Account currency mismatch'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER financial_movement_validate BEFORE INSERT ON "FinancialMovement"
  FOR EACH ROW EXECUTE FUNCTION sf_finance_validate_entry();

CREATE UNIQUE INDEX "CashAudit_one_open_per_account" ON "CashAudit" ("accountId") WHERE status = 'OPEN';

CREATE FUNCTION sf_finance_check_balance() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE balance NUMERIC; legacy NUMERIC;
BEGIN
  SELECT COALESCE(SUM(CASE WHEN direction = 'INCOME' THEN amount ELSE -amount END), 0)
    INTO balance FROM "FinancialMovement" WHERE "accountId" = NEW."accountId" AND status::text IN ('CONFIRMED', 'REVERSED');
  IF NOT EXISTS (SELECT 1 FROM "FinancialMovement" WHERE "accountId" = NEW."accountId" AND type::text = 'OPENING_BALANCE') THEN
    SELECT "initialBalance" INTO legacy FROM "FinancialAccount" WHERE id = NEW."accountId";
    balance := balance + legacy;
  END IF;
  IF balance < 0 THEN RAISE EXCEPTION 'Insufficient funds'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER financial_movement_balance AFTER INSERT ON "FinancialMovement"
  FOR EACH ROW EXECUTE FUNCTION sf_finance_check_balance();

CREATE FUNCTION sf_finance_account_identity() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.type IS DISTINCT FROM NEW.type OR OLD.currency IS DISTINCT FROM NEW.currency
    OR OLD."initialBalance" IS DISTINCT FROM NEW."initialBalance" OR OLD."openingDate" IS DISTINCT FROM NEW."openingDate" THEN
    RAISE EXCEPTION 'Account financial identity is immutable';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER financial_account_identity BEFORE UPDATE ON "FinancialAccount"
  FOR EACH ROW EXECUTE FUNCTION sf_finance_account_identity();

CREATE FUNCTION sf_finance_closed_cash() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' OR OLD.status <> 'OPEN' THEN RAISE EXCEPTION 'Closed cash audits are immutable'; END IF;
  IF NEW."accountId" IS DISTINCT FROM OLD."accountId" OR NEW."openingBalance" IS DISTINCT FROM OLD."openingBalance" OR NEW."createdAt" IS DISTINCT FROM OLD."createdAt" THEN
    RAISE EXCEPTION 'Cash opening is immutable';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER financial_cash_audit_immutable BEFORE UPDATE OR DELETE ON "CashAudit"
  FOR EACH ROW EXECUTE FUNCTION sf_finance_closed_cash();
