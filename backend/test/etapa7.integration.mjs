import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { PrismaClient, Prisma } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

if (new URL(process.env.DATABASE_URL || 'postgresql://localhost/unsafe').pathname !== '/sf_motos_intelligence_test') throw new Error('Solo base aislada; ejecutar npm test.');
const prisma = new PrismaClient();
const base = process.env.TEST_API_BASE;
const today = () => new Date().toISOString().slice(0, 10);
let cookie = '', csrf = '', client, supplier, portalCode, cash, bank, wallet, usd;
const image = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR4nGMAAQAABQABDQottAAAAABJRU5ErkJggg==';
async function req(path, body, auth = true) {
  const r = await fetch(`${base}${path}`, { method: body === undefined ? 'GET' : 'POST', headers: { 'Content-Type': 'application/json', ...(auth ? { Cookie: cookie, 'x-csrf-token': csrf } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  const data = await r.json();
  return { status: r.status, data, cookies: r.headers.getSetCookie() };
}
const write = (path, body) => req(path, { ...((path.startsWith('/finance') || path === '/motorcycles' || path === '/sales' || path.endsWith('/payments') || path.endsWith('/confirm-collection')) && !path.endsWith('/void') ? { idempotencyKey: randomUUID() } : {}), ...body });
function ok(r, status = 201) { assert.equal(r.status, status, JSON.stringify(r.data)); return r.data; }
async function account(type, currency = 'ARS', openingBalance = '10000') { return ok(await write('/finance/accounts', { name: `E7 ${type} ${randomUUID()}`, type, currency, openingBalance, openingDate: today() })); }
async function balance(id) { return (await req('/finance/accounts')).data.items.find(a => a.id === id).currentBalance; }
async function moto(extra = {}) { return ok(await write('/motorcycles', { brand: 'Honda', model: `E7-${randomUUID()}`, salePrice: '1000', purchasePrice: '600', currency: 'ARS', entryDate: today(), ...extra })); }
const payment = (amount, extra = {}) => ({ amount, method: 'CASH', currency: 'ARS', paidAt: today(), accountId: cash.id, ...extra });
async function sale(extra = {}) {
  const m = await moto();
  return ok(await write('/sales', { clientId: client.id, motorcycleId: m.id, finalPrice: '1000', currency: 'ARS', saleDate: today(), type: 'CASH', ...extra }));
}
async function financed(extra = {}) { return sale({ type: 'FINANCED', installments: [{ number: 1, amount: '500', dueDate: today() }, { number: 2, amount: '500', dueDate: today() }], ...extra }); }
const checkPayment = amount => payment(amount, { method: 'CHECK', accountId: wallet.id, checkNumber: randomUUID(), checkBank: 'E7 Bank', checkDueDate: today(), checkPhotoData: image });

test('0. entorno aislado, cuentas, cliente y proveedor', async () => {
  const login = ok(await req('/auth/login', { email: process.env.TEST_ADMIN_EMAIL, password: process.env.TEST_ADMIN_PASSWORD }, false));
  const session = await req('/auth/login', { email: process.env.TEST_ADMIN_EMAIL, password: process.env.TEST_ADMIN_PASSWORD }, false);
  ok(session);
  const cookies = Object.fromEntries(session.cookies.map(c => { const kv = c.split(';')[0]; const at = kv.indexOf('='); return [kv.slice(0, at), kv.slice(at + 1)]; }));
  cookie = Object.entries(cookies).map(([k, v]) => `${k}=${v}`).join('; '); csrf = cookies.sfm_csrf || login.csrfToken;
  cash = await account('CASH'); bank = await account('BANK'); wallet = await account('CHECK_WALLET', 'ARS', '0'); usd = await account('CASH', 'USD');
  const c = ok(await write('/clients', { firstName: 'Etapa', lastName: 'Siete', documentNumber: `97${String(Date.now()).slice(-7)}`, phone: '1123456789', address: 'Calle de pruebas 123' }));
  client = c.client; portalCode = c.accessCode;
  supplier = ok(await write('/suppliers', { name: `Proveedor E7 ${Date.now()}`, phone: '1123456789' }));
});

test('1. contado: un cobro, un ingreso y unidad vendida; ganancia distinta del efectivo', async () => {
  const before = await balance(cash.id);
  const s = await sale({ cashPayment: payment('1000') });
  assert.equal(await balance(cash.id), before + 1000);
  assert.equal(s.totals.balance, 0); assert.equal(s.pricing.grossProfit, 400);
  assert.equal((await prisma.motorcycle.findUnique({ where: { id: s.motorcycle.id } })).status, 'SOLD');
  assert.equal(await prisma.financialMovement.count({ where: { paymentId: s.payments[0].id, type: 'SALE_COLLECTION' } }), 1);
});

test('2. financiación sin anticipo no ingresa dinero; con anticipo ingresa solo lo cobrado', async () => {
  const before = await balance(cash.id);
  const a = await financed(); assert.equal(a.totals.balance, 1000); assert.equal(await balance(cash.id), before);
  const b = await financed({ downPayment: '200', installments: [{ number: 1, amount: '800', dueDate: today() }], downPaymentPayment: payment('200') });
  assert.equal(await balance(cash.id), before + 200); assert.equal(b.totals.balance, 800); assert.equal(b.installments[0].paidAmount, 0);
});

test('3. cuotas parciales, completas, adelanto y cancelación anticipada', async () => {
  let s = await financed(); const id = s.sale.id;
  s = ok(await write(`/sales/${id}/payments`, { ...payment('100'), installmentId: s.installments[0].id }));
  assert.equal(s.installments[0].paidAmount, 100); assert.equal(s.installments[0].status, 'PARTIALLY_PAID');
  s = ok(await write(`/sales/${id}/payments`, payment('600')));
  assert.equal(s.installments[0].status, 'PAID'); assert.equal(s.installments[1].paidAmount, 200);
  s = ok(await write(`/sales/${id}/payments`, payment('300')));
  assert.equal(s.totals.balance, 0); assert.ok(s.installments.every(i => i.status === 'PAID'));
});

test('4. ausencia de cuenta, tipo incompatible y moneda incorrecta hacen rollback integral', async () => {
  for (const extra of [{ accountId: undefined }, { accountId: bank.id }, { accountId: usd.id }]) {
    const m = await moto(); const count = await prisma.sale.count();
    const r = await write('/sales', { clientId: client.id, motorcycleId: m.id, finalPrice: '1000', currency: 'ARS', saleDate: today(), type: 'CASH', cashPayment: payment('1000', extra) });
    assert.equal(r.status, 400); assert.equal(await prisma.sale.count(), count);
    assert.equal((await prisma.motorcycle.findUnique({ where: { id: m.id } })).status, 'AVAILABLE');
  }
});

test('5. idempotencia persistente concurrente y conflicto de datos', async () => {
  const m = await moto(); const body = { idempotencyKey: randomUUID(), clientId: client.id, motorcycleId: m.id, finalPrice: '1000', currency: 'ARS', saleDate: today(), type: 'CASH', cashPayment: payment('1000') };
  const [a, b] = await Promise.all([req('/sales', body), req('/sales', body)]); ok(a); ok(b);
  assert.equal(a.data.sale.id, b.data.sale.id);
  assert.equal((await req('/sales', { ...body, finalPrice: '999' })).status, 409);
  const id = a.data.sale.id;
  assert.equal(await prisma.payment.count({ where: { saleId: id } }), 1);
  assert.equal(await prisma.financialOperation.count({ where: { key: body.idempotencyKey } }), 1);
});

test('6. dos cobros simultáneos no exceden el saldo de una cuota', async () => {
  const s = await financed(); const before = await balance(cash.id);
  const results = await Promise.all([write(`/sales/${s.sale.id}/payments`, { ...payment('400'), installmentId: s.installments[0].id }), write(`/sales/${s.sale.id}/payments`, { ...payment('400'), installmentId: s.installments[0].id })]);
  assert.deepEqual(results.map(r => r.status).sort(), [201, 400]); assert.equal(await balance(cash.id), before + 400);
});

test('7. compras pagadas, parciales y a crédito actualizan una sola obligación', async () => {
  for (const [funding, paidAmount] of [['PAID', '600'], ['PARTIAL', '200'], ['CREDIT', '0']]) {
    const before = await balance(cash.id);
    const m = await moto({ funding, paidAmount, accountId: cash.id, supplierId: supplier.id, dueDate: today() });
    assert.equal(await balance(cash.id), before - Number(paidAmount));
    const purchase = await prisma.purchase.findFirstOrThrow({ where: { motorcycleId: m.id } });
    const payable = await prisma.accountPayable.findFirstOrThrow({ where: { purchaseId: purchase.id } });
    assert.equal(Number(payable.paidAmount), Number(paidAmount)); assert.equal(Number(payable.totalAmount), 600);
    if (funding === 'PARTIAL') {
      const r = ok(await write(`/finance/payables/${payable.id}/payments`, { accountId: cash.id, amount: '400', paidAt: today() }));
      assert.equal(r.balance, 0); assert.equal(await balance(cash.id), before - 600);
      ok(await write(`/finance/movements/${r.movementId}/void`, { reason: 'Revertir pago proveedor' }));
      assert.equal(Number((await prisma.accountPayable.findUniqueOrThrow({ where: { id: payable.id } })).paidAmount), 200);
      assert.equal(await balance(cash.id), before - 200);
    }
  }
  const detail = ok(await req(`/suppliers/${supplier.id}`), 200);
  assert.equal(detail.motorcyclesPurchased.length, 3); assert.ok(detail.paymentsMade.length >= 2);
  assert.equal(detail.totalsByCurrency[0].totalPurchases, 1800);
});

test('8. stock inicial y costo desconocido no inventan egresos ni deudas', async () => {
  const before = await prisma.financialMovement.count(), debts = await prisma.accountPayable.count();
  const m = await moto({ funding: 'INITIAL_STOCK', purchasePrice: null });
  assert.equal(await prisma.financialMovement.count(), before); assert.equal(await prisma.accountPayable.count(), debts);
  const detail = ok(await req(`/motorcycles/${m.id}`), 200); assert.equal(detail.estimatedGrossProfit, null);
  const bad = await write('/motorcycles', { brand: 'Honda', model: 'Sin costo', salePrice: '1000', currency: 'ARS', entryDate: today(), funding: 'CREDIT', supplierId: supplier.id });
  assert.equal(bad.status, 400);
});

test('9. compra sin fondos revierte unidad, compra, obligación, auditoría y clave', async () => {
  const empty = await account('CASH', 'ARS', '0'); const key = randomUUID();
  const counts = await Promise.all([prisma.motorcycle.count(), prisma.purchase.count(), prisma.accountPayable.count(), prisma.auditLog.count()]);
  const r = await write('/motorcycles', { idempotencyKey: key, brand: 'Honda', model: 'Rollback', salePrice: '1000', purchasePrice: '600', currency: 'ARS', entryDate: today(), funding: 'PAID', paidAmount: '600', accountId: empty.id, supplierId: supplier.id });
  assert.equal(r.status, 400);
  assert.deepEqual(await Promise.all([prisma.motorcycle.count(), prisma.purchase.count(), prisma.accountPayable.count(), prisma.auditLog.count()]), counts);
  assert.equal(await prisma.financialOperation.count({ where: { key } }), 0);
});

test('10. cheque: custodia separada, acreditación única y rechazo restablecen deuda y banco', async () => {
  const before = await balance(bank.id), custody = await balance(wallet.id);
  const s = await financed();
  const pending = ok(await write(`/sales/${s.sale.id}/payments`, { ...checkPayment('500'), installmentId: s.installments[0].id }));
  const p = pending.payments[0]; assert.equal(p.status, 'PENDING_COLLECTION'); assert.equal(pending.totals.balance, 1000);
  assert.equal(await balance(wallet.id), custody + 500); assert.equal(await balance(bank.id), before);
  const body = { accountId: bank.id, idempotencyKey: randomUUID() };
  const results = await Promise.all([req(`/sales/payments/${p.id}/confirm-collection`, body), req(`/sales/payments/${p.id}/confirm-collection`, body)]); results.forEach(r => ok(r, 200));
  const cleared = ok(await req(`/sales/${s.sale.id}`), 200); assert.equal(cleared.installments[0].paidAmount, 500);
  assert.equal(await balance(bank.id), before + 500); assert.equal(await balance(wallet.id), custody);
  ok(await write(`/finance/checks/${p.check.id}/status`, { status: 'REJECTED', reason: 'Rechazo bancario documentado' }));
  const rejected = ok(await req(`/sales/${s.sale.id}`), 200); assert.equal(rejected.totals.balance, 1000); assert.equal(rejected.installments[0].paidAmount, 0);
  assert.equal(rejected.payments[0].check.status, 'REJECTED'); assert.equal(await balance(bank.id), before); assert.equal(await balance(wallet.id), custody);
  assert.equal(await prisma.paymentAllocation.count({ where: { paymentId: p.id } }), 1, 'Se conserva imputación histórica');
});

test('11. rechazo pendiente y anticipo por cheque no pagan cuotas ni dejan custodia', async () => {
  const s = await financed({ downPayment: '200', installments: [{ number: 1, amount: '800', dueDate: today() }], downPaymentPayment: checkPayment('200') });
  const p = s.payments[0];
  const cleared = ok(await write(`/sales/payments/${p.id}/confirm-collection`, { accountId: bank.id }), 200);
  assert.equal(cleared.installments[0].paidAmount, 0); assert.equal(cleared.totals.balance, 800);
  const t = await sale({ cashPayment: checkPayment('1000') });
  ok(await write(`/finance/checks/${t.payments[0].check.id}/status`, { status: 'REJECTED', reason: 'Cheque pendiente rechazado' }));
  assert.equal((await req(`/sales/${t.sale.id}`)).data.totals.balance, 1000);
});

test('12. reversión de cobro, anulación y reventa conservan historial', async () => {
  const s = await financed(); const before = await balance(cash.id);
  const paid = ok(await write(`/sales/${s.sale.id}/payments`, { ...payment('500'), installmentId: s.installments[0].id }));
  assert.equal((await write(`/finance/movements/${(await prisma.financialMovement.findFirstOrThrow({ where: { paymentId: paid.payments[0].id } })).id}/void`, { reason: 'Intento fuera del dominio' })).status, 400);
  const reversed = ok(await write(`/sales/payments/${paid.payments[0].id}/void`, { reason: 'Cobro registrado por error' }), 200);
  assert.equal(reversed.installments[0].paidAmount, 0); assert.equal(await balance(cash.id), before);
  ok(await write(`/sales/${s.sale.id}/cancel`, { reason: 'Venta anulada' }), 200);
  const resale = ok(await write('/sales', { clientId: client.id, motorcycleId: s.motorcycle.id, finalPrice: '1000', currency: 'ARS', saleDate: today(), type: 'CASH' }));
  assert.notEqual(resale.sale.id, s.sale.id); assert.equal(await prisma.sale.count({ where: { motorcycleId: s.motorcycle.id } }), 2);
});

test('13. costos vinculados no duplican egreso; monedas incompatibles no producen ganancia', async () => {
  const s = await sale(); const before = await balance(cash.id);
  const m = ok(await write('/finance/movements', { direction: 'EXPENSE', accountId: cash.id, amount: '50', currency: 'ARS', occurredAt: today(), concept: 'Traslado unidad' }));
  ok(await write('/finance/motorcycle-costs', { motorcycleId: s.motorcycle.id, description: 'Traslado documentado', amount: '50', currency: 'ARS', occurredAt: today(), movementId: m.id }));
  assert.equal(await balance(cash.id), before - 50); assert.equal((await req(`/sales/${s.sale.id}`)).data.pricing.grossProfit, 350);
  assert.equal((await write('/finance/motorcycle-costs', { motorcycleId: s.motorcycle.id, description: 'Duplicado traslado', amount: '50', currency: 'ARS', occurredAt: today(), movementId: m.id })).status, 409);
  ok(await write('/finance/motorcycle-costs', { motorcycleId: s.motorcycle.id, description: 'Reparación en dólares', amount: '5', currency: 'USD', occurredAt: today() }));
  assert.equal((await req(`/sales/${s.sale.id}`)).data.pricing.grossProfit, null);
});

test('14. conciliación histórica explícita: vincular, apertura y faltante sin duplicar', async () => {
  const s = await sale(); const actor = await prisma.user.findFirstOrThrow({ where: { email: process.env.TEST_ADMIN_EMAIL } });
  for (const resolution of ['LINKED', 'OPENING', 'POSTED']) {
    const p = await prisma.payment.create({ data: { saleId: s.sale.id, receiptNumber: `LEGACY-${randomUUID()}`, status: 'CONFIRMED', method: 'CASH', amount: '10', currency: 'ARS', paidAt: new Date(today()), registeredById: actor.id } });
    const existing = resolution === 'LINKED' ? ok(await write('/finance/movements', { accountId: cash.id, direction: 'INCOME', amount: '10', currency: 'ARS', occurredAt: today(), concept: 'Cobro histórico ya registrado' })) : null;
    const before = await balance(cash.id);
    const result = await write('/finance/reconciliation', { sourceType: 'PAYMENT', sourceId: p.id, resolution, accountId: cash.id, movementId: existing?.id, occurredAt: today(), reason: 'Verificado contra extracto y acta de apertura' });
    ok(result); assert.equal(await balance(cash.id), before + (resolution === 'POSTED' ? 10 : 0));
    assert.equal((await write('/finance/reconciliation', { sourceType: 'PAYMENT', sourceId: p.id, resolution, accountId: cash.id, reason: 'Intento de segunda conciliación' })).status, 409);
  }
  const list = ok(await req('/finance/reconciliation'), 200); assert.ok(list.resolutions.length >= 3);
});

test('15. cheque histórico no conciliado no puede acreditarse; conciliación habilita circuito', async () => {
  const s = await sale();
  const p = await prisma.payment.create({ data: { saleId: s.sale.id, receiptNumber: `OLD-CHECK-${randomUUID()}`, status: 'PENDING_COLLECTION', method: 'CHECK', amount: '50', currency: 'ARS', paidAt: new Date(today()) } });
  const c = await prisma.check.create({ data: { type: 'RECEIVED', number: randomUUID(), amount: '50', currency: 'ARS', dueDate: new Date(today()), paymentId: p.id } });
  assert.equal((await write(`/sales/payments/${p.id}/confirm-collection`, { accountId: bank.id })).status, 400);
  ok(await write('/finance/reconciliation', { sourceType: 'CHECK', sourceId: c.id, resolution: 'POSTED', accountId: wallet.id, occurredAt: today(), reason: 'Cheque físico no incluido en cartera inicial' }));
  ok(await write(`/sales/payments/${p.id}/confirm-collection`, { accountId: bank.id }), 200);
});

test('16. libro y saldos consistentes por moneda; permisos, CSRF y auditoría', async () => {
  const accounts = ok(await req('/finance/accounts'), 200);
  for (const a of accounts.items) {
    const rows = await prisma.financialMovement.findMany({ where: { accountId: a.id } });
    const expected = rows.reduce((sum, m) => m.direction === 'INCOME' ? sum.plus(m.amount) : sum.minus(m.amount), new Prisma.Decimal(0));
    assert.equal(a.currentBalance, Number(expected.toFixed(2)), a.name); assert.ok(a.currentBalance >= 0);
  }
  assert.equal((await req('/finance/reconciliation', undefined, false)).status, 401);
  const noCsrf = await fetch(`${base}/finance/reconciliation`, { method: 'POST', headers: { Cookie: cookie, 'Content-Type': 'application/json' }, body: '{}' }); assert.equal(noCsrf.status, 403);
  assert.ok(await prisma.auditLog.count({ where: { entityType: 'OperationReconciliation' } }) >= 3);
  assert.ok(await prisma.auditLog.count({ where: { action: 'PAYMENT_VOIDED' } }) >= 3);
});

test('17. portal del cliente refleja cobros y reversiones reales sin exponer cuentas privadas', async () => {
  const regenerated = ok(await write(`/clients/${client.id}/access-code`, {}));
  const code = regenerated.code || regenerated.accessCode || portalCode;
  const login = ok(await req('/client-auth/login', { code }, false));
  assert.ok(login);
  const r = await req('/client-auth/login', { code }, false); ok(r);
  const clientCookie = r.cookies.map(c => c.split(';')[0]).join('; ');
  const res = await fetch(`${base}/client-auth/summary`, { headers: { Cookie: clientCookie } });
  assert.equal(res.status, 200); const data = await res.json();
  assert.ok(JSON.stringify(data).includes('1000')); assert.ok(!JSON.stringify(data).includes(cash.id));
});

test('18. cheque emitido a proveedor: reserva deuda, debita al acreditar y rechazo restituye saldo', async () => {
  const m = await moto({ funding: 'CREDIT', paidAmount: '0', supplierId: supplier.id });
  const purchase = await prisma.purchase.findFirstOrThrow({ where: { motorcycleId: m.id } });
  const p = await prisma.accountPayable.findFirstOrThrow({ where: { purchaseId: purchase.id } });
  const before = await balance(bank.id);
  const c = ok(await write('/finance/checks', { payableId: p.id, type: 'ISSUED', number: randomUUID(), bankName: 'Banco E7', amount: '600', currency: 'ARS', dueDate: today(), accountId: bank.id, beneficiaryName: supplier.name }));
  assert.equal(await balance(bank.id), before);
  assert.equal((await write(`/finance/payables/${p.id}/payments`, { accountId: cash.id, amount: '1', paidAt: today() })).status, 400);
  ok(await write(`/finance/checks/${c.id}/status`, { status: 'DELIVERED' })); assert.equal(await balance(bank.id), before);
  ok(await write(`/finance/checks/${c.id}/status`, { status: 'CLEARED' })); assert.equal(await balance(bank.id), before - 600);
  assert.equal((await prisma.accountPayable.findUniqueOrThrow({ where: { id: p.id } })).status, 'PAID');
  ok(await write(`/finance/checks/${c.id}/status`, { status: 'REJECTED', reason: 'Débito bancario revertido' }));
  assert.equal(await balance(bank.id), before);
  assert.equal(Number((await prisma.accountPayable.findUniqueOrThrow({ where: { id: p.id } })).paidAmount), 0);
});

test('19. reversión rechazada por fondos insuficientes no restablece deuda parcialmente', async () => {
  const isolated = await account('CASH', 'ARS', '0');
  const s = await sale({ cashPayment: payment('1000', { accountId: isolated.id }) });
  ok(await write('/finance/movements', { accountId: isolated.id, direction: 'EXPENSE', amount: '1000', currency: 'ARS', occurredAt: today(), concept: 'Fondos usados antes de reversión' }));
  const r = await write(`/sales/payments/${s.payments[0].id}/void`, { reason: 'Intento sin fondos disponibles' });
  assert.equal(r.status, 400);
  const detail = ok(await req(`/sales/${s.sale.id}`), 200); assert.equal(detail.payments[0].status, 'CONFIRMED'); assert.equal(detail.totals.balance, 0);
  assert.equal(await prisma.financialMovement.count({ where: { paymentId: s.payments[0].id, type: 'REVERSAL' } }), 0);
});

test('20. stock de bajo costo o desconocido nunca permite ganancias inventadas', async () => {
  const m = await moto({ purchasePrice: null });
  const s = ok(await write('/sales', { clientId: client.id, motorcycleId: m.id, finalPrice: '1000', currency: 'ARS', saleDate: today(), type: 'CASH' }));
  assert.equal(s.pricing.grossProfit, null);
});

test('21. permisos de consulta y permisos financieros parciales no autorizan integración', async () => {
  const role = await prisma.role.findUniqueOrThrow({ where: { code: 'CONSULTA' } });
  const user = await prisma.user.create({ data: { name: 'Consulta E7', email: `${randomUUID()}@test.local`, roleId: role.id, passwordHash: await bcrypt.hash('ConsultaE7Only123!', 10) } });
  const login = await req('/auth/login', { email: user.email, password: 'ConsultaE7Only123!' }, false); ok(login);
  const cookies = Object.fromEntries(login.cookies.map(c => { const kv = c.split(';')[0], at = kv.indexOf('='); return [kv.slice(0, at), kv.slice(at + 1)]; }));
  const headers = { 'Content-Type': 'application/json', Cookie: Object.entries(cookies).map(([k, v]) => `${k}=${v}`).join('; '), 'x-csrf-token': cookies.sfm_csrf };
  const m = await moto();
  for (const [path, body] of [['/finance/reconciliation', { sourceType: 'PAYMENT', sourceId: randomUUID(), resolution: 'OPENING', accountId: cash.id, reason: 'No tiene permiso administrativo', idempotencyKey: randomUUID() }], ['/finance/motorcycle-costs', { motorcycleId: m.id, description: 'Costo sin permisos', amount: '10', currency: 'ARS', occurredAt: today(), idempotencyKey: randomUUID() }], ['/sales', { clientId: client.id, motorcycleId: m.id, type: 'CASH', finalPrice: '1000', currency: 'ARS', saleDate: today(), cashPayment: payment('1000'), idempotencyKey: randomUUID() }]]) {
    const response = await fetch(`${base}${path}`, { method: 'POST', headers, body: JSON.stringify(body) }); assert.equal(response.status, 403);
  }
  assert.equal((await prisma.motorcycle.findUniqueOrThrow({ where: { id: m.id } })).status, 'AVAILABLE');
});

test('22. cobro incluido en apertura se revierte una vez sin fabricar el ingreso histórico', async () => {
  const s = await sale(); const opening = await account('CASH', 'ARS', '100');
  const p = await prisma.payment.create({ data: { saleId: s.sale.id, receiptNumber: `INITIAL-${randomUUID()}`, method: 'CASH', status: 'CONFIRMED', currency: 'ARS', amount: '50', paidAt: new Date('2020-01-01') } });
  ok(await write('/finance/reconciliation', { sourceType: 'PAYMENT', sourceId: p.id, resolution: 'OPENING', accountId: opening.id, reason: 'Cobro documentado dentro de apertura' }));
  assert.equal(await balance(opening.id), 100);
  ok(await write(`/sales/payments/${p.id}/void`, { reason: 'Restituir deuda de cobro inicial' }), 200);
  assert.equal(await balance(opening.id), 50); assert.equal((await req(`/sales/${s.sale.id}`)).data.totals.balance, 1000);
  assert.equal((await write(`/sales/payments/${p.id}/void`, { reason: 'Reintento de reversión' })).status, 400);
  assert.equal(await balance(opening.id), 50);
});

test('23. cheque en apertura: asignación limitada, acreditación y rechazo sin doble cartera', async () => {
  const s = await sale(), opening = await account('CHECK_WALLET', 'ARS', '100');
  const p = await prisma.payment.create({ data: { saleId: s.sale.id, receiptNumber: `CHECK-INITIAL-${randomUUID()}`, method: 'CHECK', status: 'PENDING_COLLECTION', currency: 'ARS', amount: '60', paidAt: new Date('2020-01-01') } });
  const c = await prisma.check.create({ data: { paymentId: p.id, type: 'RECEIVED', number: randomUUID(), amount: '60', currency: 'ARS', dueDate: new Date(today()), createdAt: new Date('2020-01-01') } });
  ok(await write('/finance/reconciliation', { sourceType: 'CHECK', sourceId: c.id, resolution: 'OPENING', accountId: opening.id, reason: 'Cheque físico inventariado en apertura' }));
  assert.equal(await balance(opening.id), 100);
  const second = await prisma.check.create({ data: { type: 'RECEIVED', number: randomUUID(), amount: '60', currency: 'ARS', dueDate: new Date(today()), createdAt: new Date('2020-01-01') } });
  assert.equal((await write('/finance/reconciliation', { sourceType: 'CHECK', sourceId: second.id, resolution: 'OPENING', accountId: opening.id, reason: 'No debe duplicar asignación inicial' })).status, 400);
  const before = await balance(bank.id);
  ok(await write(`/sales/payments/${p.id}/confirm-collection`, { accountId: bank.id }), 200);
  assert.equal(await balance(opening.id), 40); assert.equal(await balance(bank.id), before + 60);
  ok(await write(`/finance/checks/${c.id}/status`, { status: 'REJECTED', reason: 'Banco revierte cheque histórico' }));
  assert.equal(await balance(opening.id), 40); assert.equal(await balance(bank.id), before);
  assert.equal((await req(`/sales/${s.sale.id}`)).data.totals.balance, 1000);
});

test.after(async () => { await prisma.$disconnect(); });
