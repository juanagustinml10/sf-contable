-- AlterEnum
ALTER TYPE "AuditAction" ADD VALUE 'CLIENT_ACCESS_CODE_REVOKED';
ALTER TYPE "AuditAction" ADD VALUE 'CLIENT_CREATED';
ALTER TYPE "AuditAction" ADD VALUE 'CLIENT_UPDATED';
ALTER TYPE "AuditAction" ADD VALUE 'CLIENT_ARCHIVED';
ALTER TYPE "AuditAction" ADD VALUE 'CLIENT_REACTIVATED';
ALTER TYPE "AuditAction" ADD VALUE 'SUPPLIER_CREATED';
ALTER TYPE "AuditAction" ADD VALUE 'SUPPLIER_UPDATED';
ALTER TYPE "AuditAction" ADD VALUE 'SUPPLIER_ARCHIVED';
ALTER TYPE "AuditAction" ADD VALUE 'SUPPLIER_REACTIVATED';

-- AlterTable: Client (DNI obligatorio y único, fecha de archivado)
-- La base operativa no contiene clientes sin DNI; se preservan todos los registros existentes.
ALTER TABLE "Client" ALTER COLUMN "documentNumber" SET NOT NULL;
ALTER TABLE "Client" ADD COLUMN "archivedAt" TIMESTAMP(3);

-- AlterTable: Supplier (fecha de archivado)
ALTER TABLE "Supplier" ADD COLUMN "archivedAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "Client_phone_idx" ON "Client"("phone");
CREATE INDEX "Client_status_idx" ON "Client"("status");
CREATE INDEX "Supplier_name_idx" ON "Supplier"("name");
CREATE INDEX "Supplier_isActive_idx" ON "Supplier"("isActive");
