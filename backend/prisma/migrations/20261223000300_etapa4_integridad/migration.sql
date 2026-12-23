CREATE SEQUENCE "Motorcycle_internal_code_seq";

SELECT setval(
  '"Motorcycle_internal_code_seq"',
  COALESCE(MAX(substring("internalCode" FROM '^MOT-([0-9]+)$')::bigint), 0) + 1,
  false
) FROM "Motorcycle";

CREATE UNIQUE INDEX "Motorcycle_chassisNumber_normalized_key"
ON "Motorcycle" (upper(btrim("chassisNumber")));

CREATE UNIQUE INDEX "Motorcycle_engineNumber_normalized_key"
ON "Motorcycle" (upper(btrim("engineNumber")));

CREATE TYPE "PurchaseFunding" AS ENUM ('PAID', 'PARTIAL', 'CREDIT', 'INITIAL_STOCK');

ALTER TABLE "Purchase"
ADD COLUMN "funding" "PurchaseFunding",
ADD COLUMN "initialPaidAmount" DECIMAL(14, 2),
ADD CONSTRAINT "Purchase_funding_amount_check" CHECK (
  ("funding" IS NULL AND "initialPaidAmount" IS NULL)
  OR ("funding" = 'INITIAL_STOCK' AND "initialPaidAmount" IS NULL)
  OR ("funding" IS NOT NULL AND "initialPaidAmount" IS NOT NULL AND (
    ("funding" = 'PAID' AND "initialPaidAmount" = "totalAmount" AND "totalAmount" >= 0)
    OR ("funding" = 'PARTIAL' AND "initialPaidAmount" > 0 AND "initialPaidAmount" < "totalAmount")
    OR ("funding" = 'CREDIT' AND "initialPaidAmount" = 0 AND "totalAmount" > 0)
  ))
);
