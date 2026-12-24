/** Read-only deployment control. Snapshots contain counts/hashes, not customer data or credentials. */
import { open, readFile, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { PrismaClient, Prisma } from '@prisma/client';

const text = await readFile(new URL('../.env', import.meta.url), 'utf8');
const env = Object.fromEntries(text.split(/\r?\n/).filter(l => l.trim() && !l.trim().startsWith('#')).map(l => { const at = l.indexOf('='); return [l.slice(0, at).trim(), l.slice(at + 1).trim().replace(/^(['"])(.*)\1$/, '$2')]; }));
const databaseUrl = process.env.DATABASE_URL || env.DATABASE_URL;
const [mode, filename] = process.argv.slice(2);
if (!['snapshot', 'verify', 'backup'].includes(mode) || !filename) throw new Error('Uso: node scripts/financial-state.mjs snapshot|verify|backup archivo');
if (!databaseUrl) throw new Error('DATABASE_URL no configurada.');
const url = new URL(databaseUrl);

if (mode === 'backup') {
  const reserved = await open(filename, 'wx', 0o600); await reserved.close();
  const executable = process.env.PG_DUMP_PATH || 'C:\\Program Files\\PostgreSQL\\18\\bin\\pg_dump.exe';
  const child = spawn(executable, ['--host', url.hostname, '--port', url.port || '5432', '--username', decodeURIComponent(url.username), '--dbname', decodeURIComponent(url.pathname.slice(1)), '--format=custom', '--file', filename, '--no-password'], { env: { ...process.env, PGPASSWORD: decodeURIComponent(url.password) }, stdio: ['ignore', 'ignore', 'pipe'] });
  let errors = ''; child.stderr.on('data', c => { errors += c; });
  await new Promise((resolve, reject) => { child.on('error', reject); child.on('exit', code => code === 0 ? resolve() : reject(new Error(`pg_dump falló (${code}). Revisá conexión y permisos; no se aplicó ninguna migración.`))); });
  console.log(JSON.stringify({ backup: filename, database: url.pathname.slice(1), status: 'ok' }, null, 2));
} else {
  const db = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
  try {
    const state = await db.$transaction(async tx => {
      const [sales, payments, installments, motorcycles, checks, payables, purchases, accounts, movements, clients] = await Promise.all([
        tx.sale.findMany({ orderBy: { id: 'asc' }, select: { id: true, clientId: true, motorcycleId: true, status: true, finalPrice: true, downPayment: true, financedAmount: true, currency: true } }),
        tx.payment.findMany({ orderBy: { id: 'asc' }, select: { id: true, saleId: true, accountId: true, status: true, method: true, amount: true, currency: true, paidAt: true, collectedAt: true } }),
        tx.saleInstallment.findMany({ orderBy: { id: 'asc' }, select: { id: true, saleId: true, number: true, status: true, totalAmount: true, paidAmount: true, currency: true, dueDate: true } }),
        tx.motorcycle.findMany({ orderBy: { id: 'asc' }, select: { id: true, status: true, purchasePrice: true, salePrice: true, currency: true, supplierId: true } }),
        tx.check.findMany({ orderBy: { id: 'asc' }, select: { id: true, type: true, status: true, amount: true, currency: true, accountId: true, settlementAccountId: true, paymentId: true } }),
        tx.accountPayable.findMany({ orderBy: { id: 'asc' }, select: { id: true, supplierId: true, status: true, totalAmount: true, paidAmount: true, currency: true, dueDate: true } }),
        tx.purchase.findMany({ orderBy: { id: 'asc' }, select: { id: true, supplierId: true, motorcycleId: true, totalAmount: true, initialPaidAmount: true, funding: true, currency: true, status: true } }),
        tx.financialAccount.findMany({ orderBy: { id: 'asc' } }),
        tx.financialMovement.findMany({ orderBy: { id: 'asc' } }),
        tx.client.count(),
      ]);
      const collections = { sales, payments, installments, motorcycles, checks, payables, purchases, accounts, movements };
      const hashes = Object.fromEntries(Object.entries(collections).map(([name, rows]) => [name, createHash('sha256').update(JSON.stringify(rows)).digest('hex')]));
      const totals = { ARS: { available: new Prisma.Decimal(0), checks: new Prisma.Decimal(0) }, USD: { available: new Prisma.Decimal(0), checks: new Prisma.Decimal(0) } };
      for (const account of accounts.filter(a => a.isActive)) {
        const ledger = movements.filter(m => m.accountId === account.id && ['CONFIRMED', 'REVERSED'].includes(m.status));
        const initial = ledger.some(m => m.type === 'OPENING_BALANCE') ? new Prisma.Decimal(0) : account.openingBalance;
        const balance = ledger.reduce((sum, m) => m.direction === 'INCOME' ? sum.plus(m.amount) : sum.minus(m.amount), initial);
        if (balance.lt(0)) throw new Error('Saldo negativo detectado; se requiere revisión administrativa.');
        const bucket = ['CASH', 'BANK'].includes(account.type) ? 'available' : 'checks';
        totals[account.currency][bucket] = totals[account.currency][bucket].plus(balance);
      }
      return { counts: { ...Object.fromEntries(Object.entries(collections).map(([k, rows]) => [k, rows.length])), clients }, hashes, totals, pending: { confirmedPaymentsWithoutLedger: payments.filter(p => p.status === 'CONFIRMED' && !movements.some(m => m.paymentId === p.id)).length, checksWithoutAccount: checks.filter(c => !c.accountId && ['PENDING', 'DEPOSITED'].includes(c.status)).length, purchasesWithoutFunding: purchases.filter(p => !p.funding).length } };
    }, { isolationLevel: 'RepeatableRead' });
    const normalized = JSON.parse(JSON.stringify(state));
    if (mode === 'snapshot') await writeFile(filename, JSON.stringify(normalized, null, 2), { flag: 'wx', mode: 0o600 });
    if (mode === 'verify') {
      const previous = JSON.parse(await readFile(filename, 'utf8'));
      if (JSON.stringify(previous) !== JSON.stringify(normalized)) throw new Error('El estado comercial/financiero cambió; revisar antes de confirmar el despliegue.');
    }
    console.log(JSON.stringify({ database: url.pathname.slice(1), mode, verified: true, counts: normalized.counts, totals: normalized.totals, pending: normalized.pending }, null, 2));
  } finally { await db.$disconnect(); }
}
