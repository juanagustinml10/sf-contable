import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

const BASE = process.env.TEST_API_BASE || 'http://localhost:3001/api';
const prisma = new PrismaClient();
if (new URL(process.env.DATABASE_URL || 'postgresql://localhost/unsafe').pathname !== '/sf_motos_intelligence_test') throw new Error('Esta suite requiere la base independiente de pruebas. Ejecutá npm test.');

function localEnv(key) {
  if (process.env[key]) return process.env[key];
  try {
    const envPath = resolve(dirname(fileURLToPath(import.meta.url)), '../.env');
    const line = readFileSync(envPath, 'utf8').split(/\r?\n/).find((l) => l.trim().startsWith(`${key}=`));
    return line ? line.slice(line.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '') : '';
  } catch { return ''; }
}
const ADMIN_EMAIL = process.env.TEST_ADMIN_EMAIL || localEnv('BOOTSTRAP_ADMIN_EMAIL');
const ADMIN_PASSWORD = process.env.TEST_ADMIN_PASSWORD || localEnv('BOOTSTRAP_ADMIN_PASSWORD');

let adminCookie = '';
let adminCsrf = '';
let consultaCookie = '';
let consultaCsrf = '';
let commercialSnapshot;
const snapshot = async () => JSON.stringify(await prisma.sale.findMany({ orderBy: { id: 'asc' }, include: { payments: { orderBy: { id: 'asc' }, include: { allocations: { orderBy: { id: 'asc' } }, check: true } }, installments: { orderBy: { number: 'asc' } }, motorcycle: true } }));
const created = { accounts: [], categories: [], movements: [], transfers: [], payables: [], checks: [], audits: [], users: [] };

function parseCookies(res) {
  const raw = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
  const map = {};
  for (const line of raw) { const [kv] = line.split(';'); const idx = kv.indexOf('='); if (idx !== -1) map[kv.slice(0, idx).trim()] = kv.slice(idx + 1).trim(); }
  return map;
}
function cookieHeader(c) { return Object.entries(c).map(([k,v])=>`${k}=${v}`).join('; '); }
async function req(path, { method='GET', body, cookie='', csrf='' } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (cookie) headers.Cookie = cookie;
  if (csrf) headers['x-csrf-token'] = csrf;
  const res = await fetch(`${BASE}${path}`, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
  let data = null; try { data = await res.json(); } catch { data = null; }
  return { status: res.status, data, cookies: parseCookies(res) };
}
async function login(email, password) {
  const r = await req('/auth/login', { method:'POST', body:{ email, password } });
  assert.equal(r.status, 201, `login failed ${email}: ${JSON.stringify(r.data)}`);
  return { cookie: cookieHeader(r.cookies), csrf: r.cookies.sfm_csrf || r.data?.csrfToken || '' , user: r.data.user };
}
function money(v){ return Number(Number(v).toFixed(2)); }
const today = () => new Date().toISOString().slice(0,10);

test('0. prerequisitos', async () => {
  const h = await req('/health'); assert.equal(h.status, 200);
  const a = await login(ADMIN_EMAIL, ADMIN_PASSWORD); adminCookie = a.cookie; adminCsrf = a.csrf;
  const role = await prisma.role.findUnique({ where: { code: 'CONSULTA' } });
  const email = `consulta_fin_${Date.now()}@test.local`;
  const hash = await bcrypt.hash('Consulta123!', 10);
  const u = await prisma.user.create({ data: { name:'Consulta Fin', email, passwordHash: hash, roleId: role.id } });
  created.users.push(u.id);
   const c = await login(email, 'Consulta123!'); consultaCookie = c.cookie; consultaCsrf = c.csrf;
   commercialSnapshot = await snapshot();
   assert.ok(await prisma.sale.count() >= 4, 'Las ventas reales de la suite de Etapa 5 deben conservarse.');
});

let arsCash, arsBank, usdCash, arsWallet;
test('1. creación de cuentas financieras y saldos iniciales auditables', async () => {
  const mk = async (payload) => {
    const r = await req('/finance/accounts', { method:'POST', cookie:adminCookie, csrf:adminCsrf, body: payload });
    assert.equal(r.status, 201, JSON.stringify(r.data));
    created.accounts.push(r.data.id);
    return r.data;
  };
  arsCash = await mk({ name:'Caja ARS Test', type:'CASH', currency:'ARS', openingBalance:'1000.00', openingDate: today(), notes:'test' });
  arsBank = await mk({ name:'Banco ARS Test', type:'BANK', currency:'ARS', bankName:'Banco Test', openingBalance:'5000.00', openingDate: today() });
  usdCash = await mk({ name:'Caja USD Test', type:'CASH', currency:'USD', openingBalance:'100.00', openingDate: today() });
  arsWallet = await mk({ name:'Cartera Cheques ARS Test', type:'CHECK_WALLET', currency:'ARS', openingBalance:'0.00', openingDate: today() });
  await mk({ name:'Banco USD Test', type:'BANK', currency:'USD', bankName:'Banco USD', openingBalance:'0.00', openingDate: today() });
  await mk({ name:'Cartera Cheques USD Test', type:'CHECK_WALLET', currency:'USD', openingBalance:'0.00', openingDate: today() });
  assert.equal(money(arsCash.currentBalance), 1000);
  assert.equal(money(arsBank.openingBalance), 5000);
  // opening movement exists and is auditable
  const moves = await prisma.financialMovement.findMany({ where: { accountId: arsCash.id, type: 'OPENING_BALANCE' } });
  assert.equal(moves.length, 1);
  assert.equal(money(moves[0].amount), 1000);
  assert.equal(moves[0].direction, 'INCOME');
});

test('2. ingresos y egresos manuales actualizan saldo', async () => {
  const inc = await req('/finance/movements', { method:'POST', cookie:adminCookie, csrf:adminCsrf, body:{ direction:'INCOME', accountId:arsCash.id, amount:'250.00', currency:'ARS', occurredAt:today(), concept:'Ingreso prueba', idempotencyKey:`inc-${Date.now()}` } });
  assert.equal(inc.status, 201, JSON.stringify(inc.data));
  const exp = await req('/finance/movements', { method:'POST', cookie:adminCookie, csrf:adminCsrf, body:{ direction:'EXPENSE', accountId:arsCash.id, amount:'100.00', currency:'ARS', occurredAt:today(), concept:'Egreso prueba', idempotencyKey:`exp-${Date.now()}` } });
  assert.equal(exp.status, 201, JSON.stringify(exp.data));
  const accounts = await req('/finance/accounts', { cookie:adminCookie });
  const cash = accounts.data.items.find(a=>a.id===arsCash.id);
  assert.equal(money(cash.currentBalance), 1150); // 1000 + 250 - 100
});

test('3. transferencias entre cuentas propias (misma moneda) son atómicas', async () => {
  const before = await req('/finance/accounts', { cookie:adminCookie });
  const fromBefore = before.data.items.find(a=>a.id===arsBank.id).currentBalance;
  const toBefore = before.data.items.find(a=>a.id===arsCash.id).currentBalance;
  const tr = await req('/finance/transfers', { method:'POST', cookie:adminCookie, csrf:adminCsrf, body:{ fromAccountId:arsBank.id, toAccountId:arsCash.id, amount:'500.00', currency:'ARS', occurredAt:today(), reference:'TR-1', idempotencyKey:`tr-${Date.now()}` } });
  assert.equal(tr.status, 201, JSON.stringify(tr.data));
  created.transfers.push(tr.data.id);
  const after = await req('/finance/accounts', { cookie:adminCookie });
  const fromAfter = after.data.items.find(a=>a.id===arsBank.id).currentBalance;
  const toAfter = after.data.items.find(a=>a.id===arsCash.id).currentBalance;
  assert.equal(money(fromAfter), money(fromBefore - 500));
  assert.equal(money(toAfter), money(toBefore + 500));
  // no cross currency
  const bad = await req('/finance/transfers', { method:'POST', cookie:adminCookie, csrf:adminCsrf, body:{ fromAccountId:arsBank.id, toAccountId:usdCash.id, amount:'10.00', currency:'ARS', occurredAt:today(), idempotencyKey:`trbad-${Date.now()}` } });
  assert.equal(bad.status, 400);
});

test('4. prevención de saldos negativos y validación de moneda/cuenta', async () => {
  const neg = await req('/finance/movements', { method:'POST', cookie:adminCookie, csrf:adminCsrf, body:{ direction:'EXPENSE', accountId:usdCash.id, amount:'99999.00', currency:'USD', occurredAt:today(), concept:'debe fallar', idempotencyKey:'negative-funds-test' } });
  assert.equal(neg.status, 400);
  assert.match(neg.data.message, /Saldo insuficiente|negativ/i);
  const wrongCurrency = await req('/finance/movements', { method:'POST', cookie:adminCookie, csrf:adminCsrf, body:{ direction:'INCOME', accountId:usdCash.id, amount:'10.00', currency:'ARS', occurredAt:today(), concept:'moneda mala' } });
  assert.equal(wrongCurrency.status, 400);
});

test('5. idempotencia evita movimientos duplicados', async () => {
  const key = `idem-${Date.now()}`;
  const body = { direction:'INCOME', accountId:arsCash.id, amount:'10.00', currency:'ARS', occurredAt:today(), concept:'Idem', idempotencyKey:key };
  const r1 = await req('/finance/movements', { method:'POST', cookie:adminCookie, csrf:adminCsrf, body });
  const r2 = await req('/finance/movements', { method:'POST', cookie:adminCookie, csrf:adminCsrf, body });
  assert.equal(r1.status, 201);
  assert.equal(r2.status, 201);
  const moves = await prisma.financialMovement.findMany({ where: { idempotencyKey: `manual:${key}` } });
  assert.equal(moves.length, 1);
});

test('6. operaciones simultáneas no rompen consistencia de saldo', async () => {
  // use a dedicated account
  const acc = (await req('/finance/accounts', { method:'POST', cookie:adminCookie, csrf:adminCsrf, body:{ name:'Caja Concurrencia', type:'CASH', currency:'ARS', openingBalance:'100.00', openingDate: today() } })).data;
  created.accounts.push(acc.id);
  const results = await Promise.all(Array.from({length: 10}, (_,i) => req('/finance/movements', { method:'POST', cookie:adminCookie, csrf:adminCsrf, body:{ direction:'EXPENSE', accountId:acc.id, amount:'10.00', currency:'ARS', occurredAt:today(), concept:`conc ${i}`, idempotencyKey:`conc-${acc.id}-${i}` } })));
  const ok = results.filter(r=>r.status===201).length;
  const bad = results.filter(r=>r.status===400).length;
  assert.equal(ok, 10);
  assert.equal(bad, 0);
  const final = (await req('/finance/accounts', { cookie:adminCookie })).data.items.find(a=>a.id===acc.id);
  assert.equal(money(final.currentBalance), 0);
});

test('7. cuentas por pagar: deuda, pago parcial y total con descuento real de cuenta', async () => {
  const payable = await req('/finance/payables', { method:'POST', cookie:adminCookie, csrf:adminCsrf, body:{ creditorName:'Proveedor Test', description:'Compra repuestos', totalAmount:'300.00', currency:'ARS', issueDate:today(), dueDate:today() } });
  assert.equal(payable.status, 201, JSON.stringify(payable.data));
  created.payables.push(payable.data.id);
  const accBefore = (await req('/finance/accounts', { cookie:adminCookie })).data.items.find(a=>a.id===arsCash.id).currentBalance;
  const p1 = await req(`/finance/payables/${payable.data.id}/payments`, { method:'POST', cookie:adminCookie, csrf:adminCsrf, body:{ accountId:arsCash.id, amount:'100.00', paidAt:today(), idempotencyKey:`pp1-${payable.data.id}` } });
  assert.equal(p1.status, 201, JSON.stringify(p1.data));
  const mid = await req('/finance/payables', { cookie:adminCookie });
  const midItem = mid.data.items.find(x=>x.id===payable.data.id);
  assert.equal(midItem.status, 'PARTIALLY_PAID');
  assert.equal(money(midItem.balance), 200);
  const p2 = await req(`/finance/payables/${payable.data.id}/payments`, { method:'POST', cookie:adminCookie, csrf:adminCsrf, body:{ accountId:arsCash.id, amount:'200.00', paidAt:today(), idempotencyKey:`pp2-${payable.data.id}` } });
  assert.equal(p2.status, 201, JSON.stringify(p2.data));
  const end = await req('/finance/payables', { cookie:adminCookie });
  const endItem = end.data.items.find(x=>x.id===payable.data.id);
  assert.equal(endItem.status, 'PAID');
  assert.equal(money(endItem.balance), 0);
  const accAfter = (await req('/finance/accounts', { cookie:adminCookie })).data.items.find(a=>a.id===arsCash.id).currentBalance;
  assert.equal(money(accAfter), money(accBefore - 300));
});

test('8. cheque recibido: en cartera -> acreditado mueve saldo de cartera a banco sin duplicar', async () => {
  // El cheque recibido ingresa a custodia al registrarse, nunca al adivinar el saldo.
  const chk = await req('/finance/checks', { method:'POST', cookie:adminCookie, csrf:adminCsrf, body:{ type:'RECEIVED', number:`CH-${Date.now()}`, bankName:'Banco Test', issuerName:'Cliente Test', amount:'500.00', currency:'ARS', dueDate:today(), accountId:arsWallet.id } });
  assert.equal(chk.status, 201, JSON.stringify(chk.data));
  created.checks.push(chk.data.id);
  // La cartera ya contiene el importe del cheque, pero ese importe no está disponible.
  const walletBefore = (await req('/finance/accounts', { cookie:adminCookie })).data.items.find(a=>a.id===arsWallet.id).currentBalance;
  const bankBefore = (await req('/finance/accounts', { cookie:adminCookie })).data.items.find(a=>a.id===arsBank.id).currentBalance;
  const clear = await req(`/finance/checks/${chk.data.id}/status`, { method:'POST', cookie:adminCookie, csrf:adminCsrf, body:{ status:'CLEARED', settlementAccountId:arsBank.id, occurredAt:today(), idempotencyKey:`clr-${chk.data.id}` } });
  assert.equal(clear.status, 201, JSON.stringify(clear.data));
  const walletAfter = (await req('/finance/accounts', { cookie:adminCookie })).data.items.find(a=>a.id===arsWallet.id).currentBalance;
  const bankAfter = (await req('/finance/accounts', { cookie:adminCookie })).data.items.find(a=>a.id===arsBank.id).currentBalance;
  assert.equal(money(bankAfter), money(bankBefore + 500));
  // La acreditación retira el importe de cartera y lo deposita en banco una sola vez.
  assert.equal(money(walletAfter), money(walletBefore - 500));
  const checkDb = await prisma.check.findUnique({ where: { id: chk.data.id } });
  assert.equal(checkDb.status, 'CLEARED');
});

test('9. arqueo de caja registra diferencia sin modificar saldo', async () => {
  const before = (await req('/finance/accounts', { cookie:adminCookie })).data.items.find(a=>a.id===arsCash.id).currentBalance;
  const audit = await req('/finance/cash-audits', { method:'POST', cookie:adminCookie, csrf:adminCsrf, body:{ accountId:arsCash.id, countedBalance: String(money(before - 20)), auditedAt:today(), notes:'faltante prueba' } });
  assert.equal(audit.status, 201, JSON.stringify(audit.data));
  assert.equal(money(audit.data.difference), -20);
  const after = (await req('/finance/accounts', { cookie:adminCookie })).data.items.find(a=>a.id===arsCash.id).currentBalance;
  assert.equal(money(after), money(before)); // no change
});

test('10. reversión financiera auditable', async () => {
  // The prior test closed arsCash; exercise reversal on the bank's open period.
  const mv = await req('/finance/movements', { method:'POST', cookie:adminCookie, csrf:adminCsrf, body:{ direction:'INCOME', accountId:arsBank.id, amount:'77.00', currency:'ARS', occurredAt:new Date(Date.now() - 1000).toISOString(), concept:'revertirme', idempotencyKey:`revsrc-${Date.now()}` } });
  assert.equal(mv.status, 201, JSON.stringify(mv.data));
  const before = (await req('/finance/accounts', { cookie:adminCookie })).data.items.find(a=>a.id===arsBank.id).currentBalance;
  const rev = await req(`/finance/movements/${mv.data.id}/void`, { method:'POST', cookie:adminCookie, csrf:adminCsrf, body:{ reason:'Prueba de reversión' } });
  assert.equal(rev.status, 201, JSON.stringify(rev.data));
  const after = (await req('/finance/accounts', { cookie:adminCookie })).data.items.find(a=>a.id===arsBank.id).currentBalance;
  assert.equal(money(after), money(before - 77));
  const original = await prisma.financialMovement.findUnique({ where: { id: mv.data.id } });
  assert.equal(original.status, 'CONFIRMED'); // El original es inalterable: la reversión está vinculada.
  assert.ok(await prisma.financialMovement.findUnique({ where: { reversalOfId: original.id } }));
});

test('11. separación ARS/USD y permisos', async () => {
  const accs = await req('/finance/accounts', { cookie:adminCookie });
  const ars = accs.data.items.filter(a=>a.currency==='ARS');
  const usd = accs.data.items.filter(a=>a.currency==='USD');
  assert.ok(ars.length >= 1 && usd.length >= 1);
  assert.ok(accs.data.totals.ARS.available !== undefined);
  assert.ok(accs.data.totals.USD.available !== undefined);
  // consulta cannot write
  const denied = await req('/finance/accounts', { method:'POST', cookie:consultaCookie, csrf:'', body:{ name:'X', type:'CASH', currency:'ARS', openingBalance:'0.00', openingDate:today() } });
  assert.ok([401,403].includes(denied.status));
});

test('12. preservación de ventas y pagos de la Etapa 5 (no se rompen)', async () => {
  assert.equal(await snapshot(), commercialSnapshot, 'Ventas, pagos, cheques, cuotas, imputaciones y motos deben permanecer intactos.');
  const salesApi = await req('/sales', { cookie:adminCookie });
  assert.equal(salesApi.status, 200);
});

const write = (path, body, cookie = adminCookie, csrf = adminCsrf) => req(path, { method: 'POST', body, cookie, csrf });
// A past instant avoids millisecond clock jitter between the two Windows processes.
// Do not relax the production rule that rejects future financial postings.
const now = () => new Date(Date.now() - 1000).toISOString();
const balanceOf = async id => (await req('/finance/accounts', { cookie: adminCookie })).data.items.find(a => a.id === id).currentBalance;
const manual = (accountId, amount, direction = 'INCOME', extra = {}) => ({ accountId, amount, direction, currency: 'ARS', occurredAt: now(), concept: 'Prueba de integridad', idempotencyKey: `integrity-${crypto.randomUUID()}`, ...extra });

test('13. reintentos simultáneos de una misma operación se confirman una única vez', async () => {
  const before = await balanceOf(arsBank.id);
  const body = manual(arsBank.id, '19.25');
  const results = await Promise.all(Array.from({ length: 8 }, () => write('/finance/movements', body)));
  for (const r of results) assert.equal(r.status, 201, JSON.stringify(r.data));
  assert.equal(new Set(results.map(r => r.data.id)).size, 1);
  assert.equal(await balanceOf(arsBank.id), money(before + 19.25));
  const changed = await write('/finance/movements', { ...body, amount: '20.00' });
  assert.equal(changed.status, 409);
  assert.equal(await prisma.financialOperation.count({ where: { key: body.idempotencyKey } }), 1);
});

test('14. concurrencia con fondos insuficientes nunca produce descubierto', async () => {
  const acc = await write('/finance/accounts', { name: 'Caja límite', type: 'CASH', currency: 'ARS', openingBalance: '15', openingDate: today() });
  assert.equal(acc.status, 201, JSON.stringify(acc.data));
  const results = await Promise.all(Array.from({ length: 5 }, () => write('/finance/movements', manual(acc.data.id, '10', 'EXPENSE'))));
  assert.equal(results.filter(r => r.status === 201).length, 1);
  assert.equal(results.filter(r => r.status === 400).length, 4);
  assert.equal(await balanceOf(acc.data.id), 5);
});

test('15. transferencias opuestas simultáneas y reversión completa preservan capital', async () => {
  const a = await write('/finance/accounts', { name: 'Banco A concurrente', type: 'BANK', currency: 'ARS', openingBalance: '200', openingDate: today() });
  const b = await write('/finance/accounts', { name: 'Banco B concurrente', type: 'BANK', currency: 'ARS', openingBalance: '200', openingDate: today() });
  const body = { fromAccountId: a.data.id, toAccountId: b.data.id, amount: '25.15', currency: 'ARS', occurredAt: now(), idempotencyKey: crypto.randomUUID() };
  const [out, back] = await Promise.all([write('/finance/transfers', body), write('/finance/transfers', { ...body, fromAccountId: b.data.id, toAccountId: a.data.id, idempotencyKey: crypto.randomUUID() })]);
  assert.equal(out.status, 201, JSON.stringify(out.data)); assert.equal(back.status, 201, JSON.stringify(back.data));
  assert.equal(await balanceOf(a.data.id), 200); assert.equal(await balanceOf(b.data.id), 200);
  const reverse = await write(`/finance/movements/${out.data.outMovementId}/void`, { reason: 'Reversión de transferencia completa' });
  assert.equal(reverse.status, 201, JSON.stringify(reverse.data)); assert.equal(reverse.data.reversalIds.length, 2);
  assert.equal(await balanceOf(a.data.id), 225.15); assert.equal(await balanceOf(b.data.id), 174.85);
  const retry = await write(`/finance/movements/${out.data.outMovementId}/void`, { reason: 'Reintento sin duplicación' });
  assert.equal(retry.status, 201); assert.equal(await balanceOf(a.data.id), 225.15);
});

test('16. transferencia fallida se revierte íntegramente y no deja idempotencia ni auditoría huérfana', async () => {
  const before = await balanceOf(arsBank.id), usd = await balanceOf(usdCash.id);
  const key = crypto.randomUUID();
  const result = await write('/finance/transfers', { fromAccountId: arsBank.id, toAccountId: usdCash.id, amount: '1', currency: 'ARS', occurredAt: now(), idempotencyKey: key });
  assert.equal(result.status, 400); assert.equal(await balanceOf(arsBank.id), before); assert.equal(await balanceOf(usdCash.id), usd);
  assert.equal(await prisma.financialOperation.count({ where: { key } }), 0);
});

test('17. pagos parciales simultáneos, sobrepago y reversión restauran la deuda', async () => {
  const p = await write('/finance/payables', { creditorName: 'Acreedor concurrente', description: 'Servicios', totalAmount: '100', currency: 'ARS', issueDate: today() });
  assert.equal(p.status, 201);
  const before = await balanceOf(arsBank.id);
  const results = await Promise.all(Array.from({ length: 3 }, () => write(`/finance/payables/${p.data.id}/payments`, { accountId: arsBank.id, amount: '40', paidAt: now(), idempotencyKey: crypto.randomUUID() })));
  assert.equal(results.filter(r => r.status === 201).length, 2); assert.equal(results.filter(r => r.status === 400).length, 1);
  assert.equal((await prisma.accountPayable.findUnique({ where: { id: p.data.id } })).paidAmount.toString(), '80');
  const movementId = results.find(r => r.status === 201).data.movementId;
  const reversal = await write(`/finance/movements/${movementId}/void`, { reason: 'Pago cargado por error' });
  assert.equal(reversal.status, 201, JSON.stringify(reversal.data));
  assert.equal((await prisma.accountPayable.findUnique({ where: { id: p.data.id } })).paidAmount.toString(), '40');
  assert.equal(await balanceOf(arsBank.id), money(before - 40));
});

test('18. las deudas vencidas se filtran según fecha real y no por un estado persistido obsoleto', async () => {
  const p = await write('/finance/payables', { creditorName: 'Acreedor vencido', description: 'Impuesto', totalAmount: '12', currency: 'USD', issueDate: '2020-01-01', dueDate: '2020-02-01' });
  assert.equal(p.status, 201);
  const list = await req('/finance/payables?status=OVERDUE&currency=USD', { cookie: adminCookie });
  assert.ok(list.data.items.some(x => x.id === p.data.id && x.status === 'OVERDUE'));
});

test('19. cheques en cartera no son disponibles; acreditación concurrente y reversión atómica', async () => {
  const summaryBefore = (await req('/finance/summary', { cookie: adminCookie })).data;
  const walletBefore = await balanceOf(arsWallet.id), bankBefore = await balanceOf(arsBank.id);
  const c = await write('/finance/checks', { type: 'RECEIVED', number: `Custodia-${Date.now()}`, amount: '45.25', currency: 'ARS', bankName: 'Banco prueba', dueDate: today(), accountId: arsWallet.id });
  assert.equal(c.status, 201, JSON.stringify(c.data));
  assert.equal(await balanceOf(arsWallet.id), money(walletBefore + 45.25));
  const summary = (await req('/finance/summary', { cookie: adminCookie })).data;
  assert.equal(summary.totals.ARS.available, summaryBefore.totals.ARS.available);
  const clears = await Promise.all(Array.from({ length: 5 }, () => write(`/finance/checks/${c.data.id}/status`, { status: 'CLEARED', settlementAccountId: arsBank.id })));
  for (const result of clears) assert.equal(result.status, 201, JSON.stringify(result.data));
  assert.equal(await balanceOf(arsWallet.id), walletBefore); assert.equal(await balanceOf(arsBank.id), money(bankBefore + 45.25));
  const incoming = await prisma.financialMovement.findFirst({ where: { checkId: c.data.id, type: 'CHECK_CLEARING_IN' } });
  const reversed = await write(`/finance/movements/${incoming.id}/void`, { reason: 'Acreditación incorrecta' });
  assert.equal(reversed.status, 201, JSON.stringify(reversed.data));
  assert.equal(await balanceOf(arsBank.id), bankBefore); assert.equal(await balanceOf(arsWallet.id), money(walletBefore + 45.25));
  assert.equal((await prisma.check.findUnique({ where: { id: c.data.id } })).status, 'PENDING');
  const again = await write(`/finance/checks/${c.data.id}/status`, { status: 'CLEARED', settlementAccountId: arsBank.id });
  assert.equal(again.status, 201, JSON.stringify(again.data));
});

test('20. cheque rechazado retira custodia; cheque emitido entregado no debita hasta su cobro', async () => {
  const before = await balanceOf(arsWallet.id);
  const c = await write('/finance/checks', { type: 'RECEIVED', number: 'Rechazado-1', amount: '30', currency: 'ARS', dueDate: today(), accountId: arsWallet.id });
  const rejected = await write(`/finance/checks/${c.data.id}/status`, { status: 'REJECTED', reason: 'Sin fondos' });
  assert.equal(rejected.status, 201); assert.equal(await balanceOf(arsWallet.id), before);
  const bank = await balanceOf(arsBank.id);
  const issued = await write('/finance/checks', { type: 'ISSUED', number: 'Emitido-1', amount: '10.55', currency: 'ARS', dueDate: today(), accountId: arsBank.id });
  assert.equal(issued.status, 201); assert.equal(await balanceOf(arsBank.id), bank);
  assert.equal((await write(`/finance/checks/${issued.data.id}/status`, { status: 'DELIVERED' })).status, 201);
  assert.equal(await balanceOf(arsBank.id), bank);
  assert.equal((await write(`/finance/checks/${issued.data.id}/status`, { status: 'CLEARED' })).status, 201);
  assert.equal(await balanceOf(arsBank.id), money(bank - 10.55));
});

test('21. apertura, ingresos del turno, cierre e historial de arqueos sin ajuste automático', async () => {
  const a = await write('/finance/accounts', { name: 'Caja turno USD', type: 'CASH', currency: 'USD', openingBalance: '20', openingDate: today() });
  const opened = await write('/finance/cash-audits/open', { accountId: a.data.id });
  assert.equal(opened.status, 201, JSON.stringify(opened.data));
  assert.equal((await write('/finance/cash-audits/open', { accountId: a.data.id })).status, 409);
  const m = await write('/finance/movements', manual(a.data.id, '1.25', 'INCOME', { currency: 'USD' }));
  assert.equal(m.status, 201, JSON.stringify(m.data));
  const closed = await write(`/finance/cash-audits/${opened.data.id}/close`, { countedBalance: '20.25', notes: 'Faltante de un dólar' });
  assert.equal(closed.status, 201, JSON.stringify(closed.data));
  assert.equal(money(closed.data.openingBalance), 20); assert.equal(money(closed.data.periodIncome), 1.25);
  assert.equal(money(closed.data.expectedBalance), 21.25); assert.equal(money(closed.data.difference), -1);
  assert.equal(await balanceOf(a.data.id), 21.25);
  const backdated = await write('/finance/movements', manual(a.data.id, '1', 'INCOME', { currency: 'USD', occurredAt: today() }));
  assert.equal(backdated.status, 400);
});

test('22. categorías, filtros por fecha/cuenta/moneda y validación backend', async () => {
  const cat = await write('/finance/categories', { name: 'Categoría personalizada prueba', kind: 'INCOME' });
  assert.equal(cat.status, 201);
  const mv = await write('/finance/movements', manual(arsBank.id, '0.10', 'INCOME', { categoryId: cat.data.id }));
  assert.equal(mv.status, 201, JSON.stringify(mv.data));
  const bad = await write('/finance/movements', manual(arsBank.id, '1', 'EXPENSE', { categoryId: cat.data.id }));
  assert.equal(bad.status, 400);
  const filtered = await req(`/finance/movements?accountId=${arsBank.id}&categoryId=${cat.data.id}&currency=ARS&dateFrom=${today()}&dateTo=${today()}&q=integridad`, { cookie: adminCookie });
  assert.equal(filtered.status, 200); assert.ok(filtered.data.items.some(m => m.id === mv.data.id));
  const invalid = await req('/finance/movements?type=INVALID&dateFrom=no-date', { cookie: adminCookie }); assert.equal(invalid.status, 400);
  const edit = await req(`/finance/accounts/${arsBank.id}`, { method: 'PATCH', cookie: adminCookie, csrf: adminCsrf, body: { currentBalance: 123 } });
  assert.equal(edit.status, 400);
});

test('23. comprobantes y fotografías tienen validación binaria y acceso protegido', async () => {
  const image = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR4nGMAAQAABQABDQottAAAAABJRU5ErkJggg==';
  const m = await write('/finance/movements', manual(arsBank.id, '0.10', 'INCOME', { proofData: image }));
  assert.equal(m.status, 201, JSON.stringify(m.data)); assert.equal(m.data.proofPath, undefined);
  const unauth = await fetch(`${BASE}/finance/movements/${m.data.id}/proof`); assert.equal(unauth.status, 401);
  const proof = await fetch(`${BASE}/finance/movements/${m.data.id}/proof`, { headers: { Cookie: adminCookie } });
  assert.equal(proof.status, 200); assert.match(proof.headers.get('cache-control'), /no-store/); assert.equal(proof.headers.get('content-type'), 'image/png');
  const invalid = await write('/finance/movements', manual(arsBank.id, '1', 'INCOME', { proofData: 'data:image/png;base64,aW52YWxpZA==' })); assert.equal(invalid.status, 400);
  const c = await write('/finance/checks', { type: 'RECEIVED', number: 'Foto-1', amount: '1', currency: 'ARS', dueDate: today(), accountId: arsWallet.id, photoData: image });
  assert.equal(c.status, 201, JSON.stringify(c.data));
  assert.equal((await fetch(`${BASE}/finance/checks/${c.data.id}/photo`, { headers: { Cookie: adminCookie } })).status, 200);
});

test('24. permisos específicos con CSRF válido, auditoría y aislamiento del portal', async () => {
  for (const [endpoint, body] of [['/finance/accounts', { name: 'Denegada', type: 'CASH', currency: 'ARS', openingBalance: '0', openingDate: today() }], ['/finance/movements', manual(arsBank.id, '1')], ['/finance/payables', {}], ['/finance/checks', {}], ['/finance/cash-audits/open', { accountId: usdCash.id }]]) {
    assert.equal((await write(endpoint, body, consultaCookie, consultaCsrf)).status, 403);
  }
  assert.equal((await req('/finance/accounts', { cookie: consultaCookie })).status, 200);
  const logs = await prisma.auditLog.findMany({ where: { action: { in: ['FINANCIAL_ACCOUNT_CREATED', 'FINANCIAL_MOVEMENT_CREATED', 'FINANCIAL_MOVEMENT_VOIDED', 'CHECK_STATUS_CHANGED', 'CASH_AUDIT_CREATED'] } } });
  for (const action of ['FINANCIAL_ACCOUNT_CREATED', 'FINANCIAL_MOVEMENT_CREATED', 'FINANCIAL_MOVEMENT_VOIDED', 'CHECK_STATUS_CHANGED', 'CASH_AUDIT_CREATED']) assert.ok(logs.some(l => l.action === action && l.actorUserId && l.after));
  assert.ok(!JSON.stringify(logs).includes('base64'));
});

test('25. historial inalterable a nivel PostgreSQL, reversiones únicas y consistencia de todas las cuentas', async () => {
  const movement = await prisma.financialMovement.findFirst();
  await assert.rejects(prisma.financialMovement.update({ where: { id: movement.id }, data: { amount: '999' } }));
  await assert.rejects(prisma.financialMovement.delete({ where: { id: movement.id } }));
  await assert.rejects(prisma.financialAccount.update({ where: { id: arsBank.id }, data: { openingBalance: '999' } }));
  const listed = (await req('/finance/accounts', { cookie: adminCookie })).data;
  for (const a of listed.items) {
    const rows = await prisma.financialMovement.findMany({ where: { accountId: a.id, status: { in: ['CONFIRMED', 'REVERSED'] } } });
    const sum = rows.reduce((total, m) => m.direction === 'INCOME' ? total.plus(m.amount) : total.minus(m.amount), new (await import('@prisma/client')).Prisma.Decimal(0));
    assert.equal(a.currentBalance, Number(sum.toFixed(2)), a.name); assert.ok(a.currentBalance >= 0);
  }
  assert.equal(listed.totals.ARS.available, money(listed.totals.ARS.cash + listed.totals.ARS.bank));
  assert.equal(listed.totals.USD.available, money(listed.totals.USD.cash + listed.totals.USD.bank));
});

test('26. cheques de ventas visibles sin segunda contabilización al consultar finanzas', async () => {
  const before = await prisma.financialMovement.count();
  const checks = (await req('/finance/checks', { cookie: adminCookie })).data.items;
  const legacy = checks.find(c => c.payment && c.status === 'PENDING'); assert.ok(legacy);
  assert.equal(await prisma.financialMovement.count(), before);
  assert.equal(await snapshot(), commercialSnapshot);
  const photo = await fetch(`${BASE}/finance/checks/${legacy.id}/photo`, { headers: { Cookie: adminCookie } }); assert.equal(photo.status, 200);
});

test('27. acta de apertura financiera, corte histórico y ausencia de retroactividad', async () => {
  const movements = await prisma.financialMovement.count();
  const result = await write('/finance/opening', { openingDate: today(), reconciliationNotes: 'Saldos conciliados con extractos y efectivo. Históricos Etapa 5 incluidos solo en saldos; no importar.', idempotencyKey: 'financial-opening-test' });
  assert.equal(result.status, 201, JSON.stringify(result.data));
  assert.equal(result.data.commercialIntegrationEnabled, true);
  assert.equal(await prisma.financialMovement.count(), movements);
  assert.equal((await write('/finance/opening', { openingDate: today(), reconciliationNotes: 'Cambiar acta' })).status, 409);
  const old = await write('/finance/movements', manual(arsBank.id, '1', 'INCOME', { occurredAt: '2020-01-01' })); assert.equal(old.status, 400);
});

test.after(async () => { await prisma.$disconnect(); }); // El harness recrea únicamente la BD de pruebas.
