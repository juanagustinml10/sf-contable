/** Deterministic historical ledger fixtures, exclusively in the isolated test DB. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

if (new URL(process.env.DATABASE_URL || 'postgresql://localhost/unsafe').pathname !== '/sf_motos_intelligence_test') throw new Error('Requiere BD aislada. Ejecutar npm run test:browser.');
const prisma = new PrismaClient(), base = process.env.TEST_API_BASE;
let cookie, account, usdAccount;
async function login(email, password) {
  const r = await fetch(`${base}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) });
  assert.equal(r.status, 201); return r.headers.getSetCookie().map(c => c.split(';')[0]).join('; ');
}
async function get(query, auth = cookie) { return fetch(`${base}/finance/cash-flow${query}`, { headers: auth ? { Cookie: auth } : {} }); }
async function row(type, direction, amount, day, extra = {}) {
  return prisma.financialMovement.create({ data: { accountId: extra.currency === 'USD' ? usdAccount.id : account.id, type, direction, amount, occurredAt: new Date(`${day}T12:00:00Z`), currency: 'ARS', description: 'Fixture de flujo histórico', ...extra } });
}
test.before(async () => {
  cookie = await login(process.env.TEST_ADMIN_EMAIL, process.env.TEST_ADMIN_PASSWORD);
  account = await prisma.financialAccount.create({ data: { name: `Serie histórica ${randomUUID()}`, type: 'CASH', currency: 'ARS', openingDate: new Date('2019-01-01') } });
  usdAccount = await prisma.financialAccount.create({ data: { name: `Serie histórica USD ${randomUUID()}`, type: 'CASH', currency: 'USD', openingDate: new Date('2019-01-01') } });
  await row('MANUAL_INCOME', 'INCOME', '100.25', '2020-01-15');
  await row('MANUAL_INCOME', 'INCOME', '200.50', '2020-02-01');
  await row('MANUAL_EXPENSE', 'EXPENSE', '50.10', '2020-02-29');
  const original = await row('SALE_COLLECTION', 'INCOME', '40.20', '2020-02-10', { status: 'REVERSED' });
  await row('REVERSAL', 'EXPENSE', '40.20', '2020-02-20', { reversalOfId: original.id });
  const expense = await row('MOTORCYCLE_PURCHASE', 'EXPENSE', '12.30', '2020-02-10', { status: 'REVERSED' });
  await row('REVERSAL', 'INCOME', '12.30', '2020-03-01', { reversalOfId: expense.id });
  await row('MANUAL_INCOME', 'INCOME', '2.55', '2020-02-15', { currency: 'USD' });
  for (const type of ['OPENING_BALANCE', 'INTERNAL_TRANSFER_IN', 'INTERNAL_TRANSFER_OUT', 'CURRENCY_EXCHANGE_IN', 'CURRENCY_EXCHANGE_OUT', 'CHECK_CUSTODY_IN', 'CHECK_CLEARING_OUT', 'EXCHANGE_COMMISSION']) await row(type, 'INCOME', '999999', '2020-02-10');
  await row('MANUAL_INCOME', 'INCOME', '99999', '2020-02-11', { status: 'VOIDED' });
  const exchange = await prisma.exchangeOperation.create({ data: { occurredAt: new Date('2020-02-10'), fromAccountId: account.id, toAccountId: usdAccount.id, fromCurrency: 'ARS', toCurrency: 'USD', fromAmount: '1000', toAmount: '1', exchangeRate: '1000' } });
  const check = await prisma.check.create({ data: { type: 'RECEIVED', number: `FLOWFX-${randomUUID()}`, amount: '999999', currency: 'ARS', dueDate: new Date('2020-02-10'), exchangeId: exchange.id } });
  const clearing = await row('CHECK_CLEARING_IN', 'INCOME', '999999', '2020-02-15', { checkId: check.id });
  // Some clearing entries carry only checkId, not exchangeId: resolve the link.
  await row('REVERSAL', 'EXPENSE', '999999', '2020-03-01', { checkId: check.id, reversalOfId: clearing.id });
});
test('Flujo real: seis meses, moneda separada, apertura/transferencia/cambio excluidos y reversiones sin duplicar', async () => {
  const r = await get('?dateFrom=2020-02-01&dateTo=2020-02-29'); assert.equal(r.status, 200); const data = await r.json();
  assert.deepEqual(data.period.income, { ARS: 200.5, USD: 2.55 }); assert.equal(data.period.expense.ARS, 62.4);
  assert.equal(data.previous.income.ARS, 100.25); assert.equal(data.previous.from.slice(0, 10), '2020-01-01'); assert.equal(data.previous.to.slice(0, 10), '2020-01-31');
  assert.equal(data.months.length, 6); assert.deepEqual(data.months.map(m => m.month), ['2019-09', '2019-10', '2019-11', '2019-12', '2020-01', '2020-02']);
  assert.equal(data.months[5].income.ARS, 200.5); assert.equal(data.months[0].income.ARS, 0);
  assert.equal((data.period.income.ARS / data.previous.income.ARS - 1) * 100, 100);
  assert.equal(data.accounts, undefined); assert.equal(data.debts, undefined);
  const summary = await (await fetch(`${base}/finance/summary?dateFrom=2020-02-01&dateTo=2020-02-29`, { headers: { Cookie: cookie } })).json();
  assert.deepEqual(summary.period.income, data.period.income); assert.deepEqual(summary.period.expense, data.period.expense);
});
test('Reversión en otro período descuenta del egreso original y no inventa ingresos', async () => {
  const data = await (await get('?dateFrom=2020-03-01&dateTo=2020-03-01')).json();
  assert.equal(data.period.expense.ARS, -12.3); assert.equal(data.period.income.ARS, 0);
  assert.equal(data.previous.from.slice(0, 10), '2020-02-29'); assert.equal(data.previous.expense.ARS, 50.1);
});
test('Períodos inválidos son rechazados y saldo cero no se reemplaza con datos de ejemplo', async () => {
  assert.equal((await get('?dateFrom=2020-03-02&dateTo=2020-03-01')).status, 400);
  assert.equal((await get('?dateFrom=no-es-fecha')).status, 400);
  const d = await (await get('?dateFrom=2019-10-01&dateTo=2019-10-31')).json(); assert.deepEqual(d.period.income, { ARS: 0, USD: 0 });
});
test('Permisos mínimos: movimientos permite serie, cuentas solamente no; sin sesión 401', async () => {
  assert.equal((await get('', '')).status, 401);
  for (const [code, status] of [['finance.accounts.read', 403], ['finance.movements.read', 200]]) {
    const permission = await prisma.permission.findUniqueOrThrow({ where: { code } });
    const role = await prisma.role.create({ data: { code: `FLOW_${randomUUID()}`, name: code, permissions: { create: { permissionId: permission.id } } } });
    const email = `flow-${randomUUID()}@test.local`; await prisma.user.create({ data: { name: 'Consulta de flujo', email, roleId: role.id, passwordHash: await bcrypt.hash('FlowOnly123!', 10) } });
    const auth = await login(email, 'FlowOnly123!'); assert.equal((await get('?dateFrom=2020-02-01&dateTo=2020-02-29', auth)).status, status);
  }
});
test.after(async () => {
  // The ledger is append-only, including in tests. The harness owns and recreates
  // this isolated database; never bypass its history-protection triggers.
  await prisma.$disconnect();
});
