-- Etapa 9: audit only. No accounts, balances, movements or customer fixtures.
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'PORTAL_SETTINGS_UPDATED';
