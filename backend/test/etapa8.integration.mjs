import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

if (new URL(process.env.DATABASE_URL || 'postgresql://localhost/unsafe').pathname !== '/sf_motos_intelligence_test') throw new Error('Solo base aislada; ejecutar npm test.');
const prisma = new PrismaClient();
const base = process.env.TEST_API_BASE;
const today = () => new Date().toISOString().slice(0, 10);
const image = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR4nGMAAQAABQABDQottAAAAABJRU5ErkJggg==';
let cookie = '', csrf = '', consultaCookie = '', consultaCsrf = '';
let arsCash, usdCash, arsBank, usdBank, arsWallet, usdWallet, pendingAtStart;

async function req(path, body, auth = true, cookies = cookie, csrfToken = csrf) {
  const r = await fetch(`${base}${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'Content-Type': 'application/json', ...(auth ? { Cookie: cookies, 'x-csrf-token': csrfToken } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let data; try { data = await r.json(); } catch { data = null; }
  return { status: r.status, data, cookies: r.headers.getSetCookie() };
}
const write = (path, body, cookies = cookie, csrfToken = csrf) => req(path, { idempotencyKey: randomUUID(), ...body }, true, cookies, csrfToken);
function ok(r, status = 201) { assert.equal(r.status, status, JSON.stringify(r.data)); return r.data; }
async function balance(id) { return (await req('/finance/accounts')).data.items.find(a => a.id === id).currentBalance; }
async function login(email, password) {
  const r = await req('/auth/login', { email, password }, false);
  ok(r);
  const map = Object.fromEntries(r.cookies.map(c => { const kv = c.split(';')[0]; const idx = kv.indexOf('='); return [kv.slice(0, idx), kv.slice(idx + 1)]; }));
  return { cookie: Object.entries(map).map(([k, v]) => `${k}=${v}`).join('; '), csrf: map.sfm_csrf || r.data.csrfToken };
}

test('0. entorno aislado, permisos específicos y ausencia de cuentas configuradas', async () => {
  const admin = await login(process.env.TEST_ADMIN_EMAIL, process.env.TEST_ADMIN_PASSWORD);
  cookie = admin.cookie; csrf = admin.csrf;
  const role = await prisma.role.findUniqueOrThrow({ where: { code: 'CONSULTA' } });
  const email = `consulta_fx_${Date.now()}@test.local`;
  await prisma.user.create({ data: { name: 'Consulta FX', email, passwordHash: await bcrypt.hash('Consulta123!', 10), roleId: role.id } });
  const c = await login(email, 'Consulta123!');
  consultaCookie = c.cookie; consultaCsrf = c.csrf;
  pendingAtStart = await prisma.payment.count({ where: { status: 'CONFIRMED', movements: { none: {} } } });
  const denied = await write('/finance/exchanges', { kind: 'THIRD_PARTY', occurredAt: today(), fromAccountId: randomUUID(), fromAmount: '100', toAccountId: randomUUID(), toAmount: '10' }, consultaCookie, consultaCsrf);
  assert.equal(denied.status, 403);
  ok(await req('/finance/exchanges', undefined, true, consultaCookie, consultaCsrf), 200);
  assert.equal((await prisma.permission.findUnique({ where: { code: 'finance.exchanges.read' } })).name, 'Ver cambio de monedas');
});

test('1. sin cuentas reales configuradas: vista previa explica la configuración previa', async () => {
  const preview = ok(await req('/finance/exchanges/preview', { kind: 'THIRD_PARTY', occurredAt: today(), fromAccountId: randomUUID(), fromAmount: '100', toAccountId: randomUUID(), toAmount: '10' }), 200);
  assert.equal(preview.ok, false);
  assert.ok(preview.issues.join(' ').includes('cuenta de origen no existe'));
});

test('2. cuentas reales de prueba: efectivo, banco y carteras ARS/USD', async () => {
  const needsWallet = ok(await req('/finance/exchanges/preview', {
    kind: 'THIRD_PARTY', occurredAt: today(), fromAccountId: randomUUID(), fromAmount: '100', toAccountId: randomUUID(), toAmount: '10',
    check: { side: 'RECEIVED', number: 'CH-1', dueDate: today() },
  }), 200);
  assert.equal(needsWallet.ok, false);
  const mk = async (type, currency, openingBalance = '10000') => ok(await write('/finance/accounts', { name: `E8 ${type} ${currency} ${randomUUID()}`, type, currency, openingBalance, openingDate: today() }));
  arsCash = await mk('CASH', 'ARS', '50000');
  usdCash = await mk('CASH', 'USD', '1000');
  arsBank = await mk('BANK', 'ARS', '100000');
  usdBank = await mk('BANK', 'USD', '2000');
  arsWallet = await mk('CHECK_WALLET', 'ARS', '0.00');
  usdWallet = await mk('CHECK_WALLET', 'USD', '0.00');
  assert.equal(await balance(arsCash.id), 50000);
});

test('3. compra manual ARS→USD: vista previa, cotización implícita, comisión separada e idempotencia', async () => {
  const body = {
    idempotencyKey: `e8-buy-${randomUUID()}`,
    kind: 'THIRD_PARTY', occurredAt: today(),
    fromAccountId: arsCash.id, fromAmount: '10000.00',
    toAccountId: usdCash.id, toAmount: '100.00',
    feeAmount: '200.00', feeCurrency: 'ARS', feeAccountId: arsCash.id,
    counterpartyName: 'Cambista Prueba', reference: 'REC-8-1', notes: 'Compra manual',
    proofData: image,
  };
  const preview = ok(await req('/finance/exchanges/preview', body), 200);
  assert.equal(preview.ok, true, JSON.stringify(preview.issues));
  assert.equal(preview.implicitRate, 100);
  assert.equal(preview.profitability.determined, false);
  assert.equal(preview.profitability.label, 'No determinada');
  assert.equal(preview.previewAccounts.find(a => a.id === arsCash.id).balanceAfter, 40200);
  assert.equal(preview.previewAccounts.find(a => a.id === usdCash.id).balanceAfter, 1100);

  const created = ok(await write('/finance/exchanges', body));
  assert.equal(created.fromAmount, 10000); assert.equal(created.toAmount, 100);
  assert.equal(created.implicitRate, 100);
  assert.equal(created.settlementStatus, 'COMPLETED');
  assert.equal(await balance(arsCash.id), 40200);
  assert.equal(await balance(usdCash.id), 1100);
  const detail = ok(await req(`/finance/exchanges/${created.id}`), 200);
  assert.ok(detail.createdBy?.name?.includes('Administrador') || detail.createdBy?.name?.includes('Admin'));
  assert.ok(detail.audit.some(a => a.action === 'EXCHANGE_OPERATION_CREATED'));
  assert.equal(detail.legs.length, 2);
  assert.ok(detail.movements.some(m => m.type === 'CURRENCY_EXCHANGE_OUT'));
  assert.ok(detail.movements.some(m => m.type === 'CURRENCY_EXCHANGE_IN'));
  assert.ok(detail.movements.some(m => m.type === 'EXCHANGE_COMMISSION' && m.amount === 200));
  const proof = await fetch(`${base}/finance/exchanges/${created.id}/proof`, { headers: { Cookie: cookie, 'x-csrf-token': csrf } });
  assert.equal(proof.status, 200);
  assert.equal(proof.headers.get('content-type'), 'image/png');
  const summary = ok(await req('/finance/summary'), 200);
  assert.equal(summary.exchangeCommissions.ARS, 200);
  assert.equal(summary.exchangeCommissions.USD, 0);
  const replay = ok(await req('/finance/exchanges', body));
  assert.equal(replay.id, created.id);
  assert.equal(await prisma.exchangeOperation.count({ where: { idempotencyKey: `exchange:${body.idempotencyKey}` } }), 1);
});

test('4. rentabilidad solo con referencia manual; sin importe intercambiado como ganancia', async () => {
  const before = await prisma.financialMovement.count();
  const body = {
    kind: 'THIRD_PARTY', occurredAt: today(),
    fromAccountId: arsCash.id, fromAmount: '9500.00',
    toAccountId: usdCash.id, toAmount: '100.00',
    referenceRate: '105.000000',
    counterpartyName: 'Referencia manual',
  };
  const p = ok(await req('/finance/exchanges/preview', body), 200);
  assert.equal(p.profitability.determined, true);
  assert.equal(p.profitability.spreadArs, 1000);
  const ex = ok(await write('/finance/exchanges', body));
  assert.equal(ex.profitability.spreadArs, 1000);
  assert.equal(await prisma.financialMovement.count(), before + 2);
  assert.equal(await balance(arsCash.id), 30700);
  assert.equal(await balance(usdCash.id), 1200);
});

test('5. transferencia propia misma moneda: sin tasa, comisión ni ganancia', async () => {
  const p = ok(await req('/finance/exchanges/preview', { kind: 'OWN_TRANSFER', occurredAt: today(), fromAccountId: arsCash.id, fromAmount: '1700', toAccountId: arsBank.id, toAmount: '1700' }), 200);
  assert.equal(p.ok, true, JSON.stringify(p.issues));
  assert.equal(p.implicitRate, 0);
  assert.equal(p.profitability.determined, false);
  const ex = ok(await write('/finance/exchanges', { kind: 'OWN_TRANSFER', occurredAt: today(), fromAccountId: arsCash.id, fromAmount: '1700', toAccountId: arsBank.id, toAmount: '1700' }));
  assert.equal(ex.implicitRate, null);
  assert.equal(ex.settlementStatus, 'COMPLETED');
  assert.equal(await balance(arsCash.id), 29000);
  assert.equal(await balance(arsBank.id), 101700);
  const detail = ok(await req(`/finance/exchanges/${ex.id}`), 200);
  assert.ok(detail.movements.some(m => m.type === 'INTERNAL_TRANSFER_OUT'));
  assert.ok(detail.movements.some(m => m.type === 'INTERNAL_TRANSFER_IN'));
  assert.equal(await prisma.financialTransfer.count({ where: { idempotencyKey: { startsWith: 'exchange-transfer:' } } }), 1);
});

test('6. rechazos: saldo insuficiente, kind inconsistente y sin endoso de cheques', async () => {
  const insufficient = await write('/finance/exchanges', { kind: 'THIRD_PARTY', occurredAt: today(), fromAccountId: arsCash.id, fromAmount: '9999999', toAccountId: usdCash.id, toAmount: '1' });
  assert.equal(insufficient.status, 400);
  const mismatch = await write('/finance/exchanges', { kind: 'OWN_TRANSFER', occurredAt: today(), fromAccountId: arsCash.id, fromAmount: '100', toAccountId: usdCash.id, toAmount: '1' });
  assert.equal(mismatch.status, 400);
});

test('7. cheque recibido pendiente: no es dinero disponible ni libera la entrega hasta acreditarse', async () => {
  const number = `REC-${randomUUID()}`;
  const body = {
    kind: 'THIRD_PARTY', occurredAt: today(),
    fromAccountId: arsBank.id, fromAmount: '10000.00',
    toAccountId: usdBank.id, toAmount: '100.00',
    feeAmount: '50.00', feeCurrency: 'USD', feeAccountId: usdCash.id,
    counterpartyName: 'Cliente Cheque',
    check: { side: 'RECEIVED', number, dueDate: today(), bankName: 'Banco Emisor', checkWalletAccountId: usdWallet.id },
  };
  const preview = ok(await req('/finance/exchanges/preview', body), 200);
  assert.equal(preview.ok, true, JSON.stringify(preview.issues));
  assert.equal(preview.previewAccounts.find(a => a.id === usdCash.id).balanceAfter, 1200);
  assert.equal(preview.previewAccounts.find(a => a.id === usdCash.id).balanceAfterOnSettlement, 1250);
  assert.equal(preview.previewAccounts.find(a => a.id === arsBank.id).balanceAfter, 101700);
  const ex = ok(await write('/finance/exchanges', body));
  assert.equal(ex.settlementStatus, 'PENDING');
  assert.equal(await balance(usdCash.id), 1200);
  assert.equal(await balance(arsBank.id), 101700);
  assert.equal(ex.checks[0].status, 'PENDING');
  const check = await prisma.check.findUniqueOrThrow({ where: { id: ex.checks[0].id } });
  assert.equal(check.exchangeId, ex.id);
  assert.equal(check.accountId, usdWallet.id);
  assert.equal(check.currency, 'USD');
  assert.equal(Number(check.amount), 100);
  const totals = (await req('/finance/summary')).data.totals;
  assert.equal(totals.USD.checks, 100); // custody tracked separately from available money
  const availableUsd = (await req('/finance/summary')).data.accounts
    .filter(a => a.currency === 'USD' && a.isActive && ['CASH', 'BANK'].includes(a.type))
    .reduce((sum, a) => sum + a.currentBalance, 0);
  assert.equal(totals.USD.available, availableUsd); // pending check is not available money
  assert.ok((await req('/finance/summary')).data.checks.upcoming.some(c => c.id === check.id));
  const endorse = await write(`/finance/checks/${check.id}/status`, { status: 'DELIVERED', reason: 'endoso' });
  assert.equal(endorse.status, 400);

  const beforeUsdBank = await balance(usdBank.id);
  const cleared = ok(await write(`/finance/checks/${check.id}/status`, { status: 'CLEARED', settlementAccountId: usdBank.id }));
  assert.equal(cleared.status, 'CLEARED');
  const after = ok(await req(`/finance/exchanges/${ex.id}`), 200);
  assert.equal(after.settlementStatus, 'COMPLETED');
  const leg = after.legs.find(l => l.checkId === check.id);
  assert.equal(leg.status, 'RELEASED');
  const settleMovement = await prisma.financialMovement.findUniqueOrThrow({ where: { id: leg.movementId } });
  assert.equal(settleMovement.type, 'CHECK_CLEARING_IN');
  assert.equal(await balance(usdBank.id), beforeUsdBank + 100);
  assert.equal(await balance(usdCash.id), 1250);
  assert.equal(await balance(arsBank.id), 91700);
  assert.equal((await req('/finance/summary')).data.exchangeCommissions.USD, 50);
});

test('8. cheque recibido rechazado cancela la liquidación sin desequilibrar saldos', async () => {
  const beforeUsd = await balance(usdCash.id);
  const ex = ok(await write('/finance/exchanges', {
    kind: 'THIRD_PARTY', occurredAt: today(),
    fromAccountId: usdCash.id, fromAmount: '50.00',
    toAccountId: arsBank.id, toAmount: '5000.00',
    check: { side: 'RECEIVED', number: `REJ-${randomUUID()}`, dueDate: today(), checkWalletAccountId: arsWallet.id },
  }));
  assert.equal(ex.settlementStatus, 'PENDING');
  assert.equal(await balance(arsCash.id), 29000);
  ok(await write(`/finance/checks/${ex.checks[0].id}/status`, { status: 'REJECTED', reason: 'Sin fondos' }));
  const after = ok(await req(`/finance/exchanges/${ex.id}`), 200);
  assert.equal(after.settlementStatus, 'CANCELED');
  assert.equal(await balance(arsCash.id), 29000);
  assert.equal(await balance(usdCash.id), beforeUsd);
});

test('9. cheque propio emitido: la entrega se libera solo al débito bancario', async () => {
  const beforeUsd = await balance(usdCash.id), beforeArsBank = await balance(arsBank.id);
  const ex = ok(await write('/finance/exchanges', {
    kind: 'THIRD_PARTY', occurredAt: today(),
    fromAccountId: arsBank.id, fromAmount: '20000.00',
    toAccountId: usdCash.id, toAmount: '200.00',
    check: { side: 'ISSUED', number: `EMI-${randomUUID()}`, dueDate: today() },
  }));
  assert.equal(ex.settlementStatus, 'PENDING');
  assert.equal(await balance(usdCash.id), beforeUsd);
  assert.equal(await balance(arsBank.id), beforeArsBank);
  ok(await write(`/finance/checks/${ex.checks[0].id}/status`, { status: 'CLEARED' }));
  const after = ok(await req(`/finance/exchanges/${ex.id}`), 200);
  assert.equal(after.settlementStatus, 'COMPLETED');
  assert.equal(await balance(usdCash.id), beforeUsd + 200);
  assert.equal(await balance(arsBank.id), beforeArsBank - 20000);
});

test('10. anulación por reversiones auditadas sin borrar historial', async () => {
  const ex = ok(await write('/finance/exchanges', {
    kind: 'THIRD_PARTY', occurredAt: today(),
    fromAccountId: usdCash.id, fromAmount: '100.00',
    toAccountId: arsCash.id, toAmount: '11000.00',
    feeAmount: '10.00', feeCurrency: 'ARS', feeAccountId: arsCash.id,
    counterpartyName: 'Anular',
  }));
  const beforeArs = await balance(arsCash.id), beforeUsd = await balance(usdCash.id);
  const voided = ok(await write(`/finance/exchanges/${ex.id}/void`, { reason: 'Error de importe confirmado' }));
  assert.equal(voided.status, 'VOIDED');
  assert.equal(voided.settlementStatus, 'VOIDED');
  assert.equal(await balance(arsCash.id), beforeArs - 11000 - 10);
  assert.equal(await balance(usdCash.id), beforeUsd + 100);
  const detail = ok(await req(`/finance/exchanges/${ex.id}`), 200);
  assert.ok(detail.audit.some(a => a.action === 'EXCHANGE_OPERATION_VOIDED'));
  assert.ok(detail.movements.some(m => m.reversal));
  assert.equal(await prisma.exchangeOperation.count({ where: { id: ex.id } }), 1);
  assert.equal((await write(`/finance/exchanges/${ex.id}/void`, { reason: 'Error de importe confirmado' })).data.id, ex.id);
});

test('11. búsqueda, filtros, inalterabilidad y conservación de conciliaciones pendientes', async () => {
  const list = ok(await req('/finance/exchanges?q=Anular&status=VOIDED'), 200);
  assert.ok(list.total >= 1);
  const filtered = ok(await req(`/finance/exchanges?dateFrom=${today()}&dateTo=${today()}&settlementStatus=COMPLETED`), 200);
  assert.ok(filtered.items.length >= 3);
  const one = await prisma.exchangeOperation.findFirstOrThrow({ where: { status: 'CONFIRMED' } });
  await assert.rejects(prisma.exchangeOperation.update({ where: { id: one.id }, data: { fromAmount: '1.00' } }), /no se modifican/);
  const leg = await prisma.exchangeLeg.findFirstOrThrow({ where: { exchangeId: one.id } });
  await assert.rejects(prisma.exchangeLeg.delete({ where: { id: leg.id } }), /no se eliminan/);
  const pending = await prisma.payment.count({ where: { status: 'CONFIRMED', movements: { none: {} } } });
  assert.equal(pending, pendingAtStart);
});

test('12. paginación válida, transferencia desigual y montos nulos rechazados', async () => {
  ok(await req('/finance/exchanges?page=1&limit=15'), 200);
  assert.equal((await req('/finance/exchanges?page=0')).status, 400);
  assert.equal((await write('/finance/exchanges', { kind: 'OWN_TRANSFER', occurredAt: today(), fromAccountId: arsCash.id, fromAmount: '100', toAccountId: arsBank.id, toAmount: '200' })).status, 400);
  assert.equal((await write('/finance/exchanges', { kind: 'THIRD_PARTY', occurredAt: today(), fromAccountId: arsCash.id, fromAmount: '100', toAccountId: usdCash.id, toAmount: '0' })).status, 400);
});

test('13. cheque acreditado luego rechazado revierte fondos, contraparte y comisión una sola vez', async () => {
  const beforeArs = await balance(arsCash.id), beforeUsd = await balance(usdBank.id);
  const ex = ok(await write('/finance/exchanges', { kind: 'THIRD_PARTY', occurredAt: today(), fromAccountId: arsCash.id, fromAmount: '1000', toAccountId: usdBank.id, toAmount: '10', feeAmount: '5', feeCurrency: 'ARS', feeAccountId: arsCash.id, check: { side: 'RECEIVED', number: `LATE-${randomUUID()}`, dueDate: today(), checkWalletAccountId: usdWallet.id } }));
  const id = ex.checks[0].id;
  assert.equal((await write(`/finance/checks/${id}/status`, { status: 'CLEARED', settlementAccountId: arsBank.id })).status, 400);
  ok(await write(`/finance/checks/${id}/status`, { status: 'CLEARED', settlementAccountId: usdBank.id }));
  assert.equal(await balance(arsCash.id), beforeArs - 995);
  assert.equal(await balance(usdBank.id), beforeUsd + 10);
  ok(await write(`/finance/checks/${id}/status`, { status: 'REJECTED', reason: 'Rechazo posterior a acreditación' }));
  assert.equal(await balance(arsCash.id), beforeArs); assert.equal(await balance(usdBank.id), beforeUsd);
  const detail = ok(await req(`/finance/exchanges/${ex.id}`), 200);
  assert.equal(detail.settlementStatus, 'CANCELED');
  assert.equal(detail.movements.filter(m => m.type === 'REVERSAL').length, 5);
  ok(await write(`/finance/checks/${id}/status`, { status: 'REJECTED', reason: 'Reintento' }));
  assert.equal(await balance(arsCash.id), beforeArs);
});

test('14. concurrencia persistente y prohibición de reversión financiera aislada', async () => {
  const body = { idempotencyKey: randomUUID(), kind: 'THIRD_PARTY', occurredAt: today(), fromAccountId: arsCash.id, fromAmount: '100', toAccountId: usdCash.id, toAmount: '1' };
  const [a, b] = await Promise.all([req('/finance/exchanges', body), req('/finance/exchanges', body)]);
  ok(a); ok(b); assert.equal(a.data.id, b.data.id);
  assert.equal((await req('/finance/exchanges', { ...body, toAmount: '2' })).status, 409);
  const movement = a.data.movements.find(m => m.type === 'CURRENCY_EXCHANGE_IN');
  assert.equal((await write(`/finance/movements/${movement.id}/void`, { reason: 'Reversión parcial no permitida' })).status, 400);
  const beforeArs = await balance(arsCash.id), beforeUsd = await balance(usdCash.id);
  ok(await write(`/finance/exchanges/${a.data.id}/void`, { reason: 'Fin de prueba concurrente' }));
  assert.equal(await balance(arsCash.id), beforeArs + 100); assert.equal(await balance(usdCash.id), beforeUsd - 1);
});
