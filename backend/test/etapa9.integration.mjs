import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

if (new URL(process.env.DATABASE_URL || 'postgresql://localhost/unsafe').pathname !== '/sf_motos_intelligence_test') throw new Error('Usar npm test. Solo base aislada.');
const db = new PrismaClient(), base = process.env.TEST_API_BASE;
const day = (offset = 0) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
const image = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR4nGMAAQAABQABDQottAAAAABJRU5ErkJggg==';
let admin, a, b, empty, ars, usd, bank, wallet, cashSale, financed, usdSale, receipt, pendingCheck, pendingAtStart;
async function request(route, body, session = admin, method = body === undefined ? 'GET' : 'POST') {
  const r = await fetch(`${base}${route}`, { method, headers: { 'Content-Type': 'application/json', ...(session ? { Cookie: session.cookie, 'x-csrf-token': session.csrf } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  const type = r.headers.get('content-type') || ''; const data = type.includes('application/json') ? await r.json() : await r.text();
  return { status: r.status, data, headers: r.headers, cookies: r.headers.getSetCookie() };
}
function ok(r, status = 201) { assert.equal(r.status, status, JSON.stringify(r.data)); return r.data; }
async function login(code) {
  const r = await request(code ? '/client-auth/login' : '/auth/login', code ? { code } : { email: process.env.TEST_ADMIN_EMAIL, password: process.env.TEST_ADMIN_PASSWORD }, null); ok(r);
  return { cookie: r.cookies.map(c => c.split(';')[0]).join('; '), csrf: r.data.csrfToken, client: r.data.client };
}
// Igual criterio que las suites existentes: solo las rutas que aceptan clave de idempotencia.
const keyed = route => (route.startsWith('/finance') || route === '/motorcycles' || route === '/sales' || route.endsWith('/payments')) && !route.endsWith('/void');
const write = (route, body) => request(route, { ...(keyed(route) ? { idempotencyKey: randomUUID() } : {}), ...body });
const summary = async session => ok(await request('/client-auth/summary', undefined, session), 200);
const pay = (amount, currency = 'ARS', extra = {}) => ({ amount, currency, method: 'CASH', accountId: currency === 'ARS' ? ars.id : usd.id, paidAt: day(), ...extra });
async function client(firstName) {
  const r = ok(await write('/clients', { firstName, lastName: 'Portal nueve', documentNumber: `9${randomUUID().replace(/\D/g, '').slice(0, 8)}`, phone: '1123456789', address: 'Solo pruebas aisladas' }));
  return { ...await login(r.accessCode), record: r.client, code: r.accessCode };
}
async function sale(owner, currency, financed = false, photo = false) {
  const moto = ok(await write('/motorcycles', { brand: 'Honda', model: `Portal ${randomUUID()}`, salePrice: '1000', purchasePrice: '600', currency, entryDate: day(), notes: 'INTERNO-NO-PORTAL', ...(photo ? { photoData: image } : {}) }));
  const created = ok(await write('/sales', { clientId: owner.record.id, motorcycleId: moto.id, currency, finalPrice: '1000', saleDate: day(), type: financed ? 'FINANCED' : 'CASH', notes: 'NOTA-ADMIN-SECRETA', ...(financed ? { downPayment: '200', downPaymentPayment: pay('200', currency), installments: [{ number: 1, amount: '400', dueDate: day() }, { number: 2, amount: '400', dueDate: day(30) }] } : { cashPayment: pay('1000', currency) }) }));
  // La API valida contra la apertura financiera: el vencimiento vencido se fija como fixture histórico directo.
  if (financed) await db.saleInstallment.update({ where: { id: created.installments[0].id }, data: { dueDate: new Date(`${day(-2)}T12:00:00Z`) } }); // Also overdue during the UTC/Argentina date boundary.
  return created;
}

test('Etapa 9: entorno, código privado sin requisitos adicionales y estado vacío', async () => {
  admin = await login();
  pendingAtStart = await db.payment.count({ where: { status: 'CONFIRMED', movements: { none: {} } } });
  const account = async (type, currency) => ok(await write('/finance/accounts', { name: `Portal ${type} ${currency} ${randomUUID()}`, type, currency, openingDate: day(), openingBalance: '0' }));
  ars = await account('CASH', 'ARS'); usd = await account('CASH', 'USD'); bank = await account('BANK', 'ARS'); wallet = await account('CHECK_WALLET', 'ARS');
  a = await client('Ana'); b = await client('Bruno'); empty = await client('Sin compras');
  assert.match(a.code, /^\d{12}$/);
  assert.deepEqual(Object.keys(a.client).sort(), ['firstName', 'lastName', 'status']);
  const s = await summary(empty); assert.deepEqual(s.sections.operations, []); assert.deepEqual(s.totals, []);
});

test('Etapa 9: contado, financiación, anticipo y monedas separadas con Decimal', async () => {
  cashSale = await sale(a, 'ARS', false, true); financed = await sale(a, 'ARS', true); usdSale = await sale(a, 'USD', true);
  await sale(b, 'ARS', false, true);
  const s = await summary(a);
  assert.equal(s.sections.operations.length, 3);
  assert.deepEqual(s.totals.map(t => [t.currency, t.pending, t.totalPaid]), [['ARS', 800, 1200], ['USD', 800, 200]]);
  const financedOp = s.sections.operations.find(o => o.type === 'FINANCED' && o.currency === 'ARS');
  assert.equal(financedOp.downPaymentPaid, 200); assert.equal(financedOp.financedAmount, 800); assert.equal(financedOp.installmentsCount, 2); assert.equal(financedOp.paidInstallments, 0); assert.equal(financedOp.progress, 0);
  assert.equal(s.totals[0].overdueCount, 1); assert.equal(s.totals[0].nextDue.number, 2);
});

test('Etapa 9: datos mínimos sin UUID, códigos privados, cuentas ni datos de terceros', async () => {
  const s = await summary(a), json = JSON.stringify(s);
  for (const forbidden of [a.record.id, a.code, a.record.documentNumber, b.record.id, ars.id, financed.sale.id, financed.motorcycle.id, 'INTERNO-NO-PORTAL', 'NOTA-ADMIN-SECRETA']) assert.ok(!json.includes(forbidden), forbidden);
  for (const forbidden of ['purchasePrice', 'grossProfit', 'accountId', 'bankName', 'checkNumber', 'photoPath', 'proofPath', 'accessCode', 'registeredBy', 'reference', 'notes']) assert.ok(!json.includes(`"${forbidden}"`), forbidden);
  assert.equal((await summary(b)).sections.operations.length, 1);
  const me = ok(await request('/client-auth/me', undefined, a), 200); assert.deepEqual(Object.keys(me.client).sort(), ['firstName', 'lastName', 'status']);
});

test('Etapa 9: autorización de fotos y recibos también con referencias conocidas', async () => {
  const s = await summary(a); const op = s.sections.operations.find(o => o.type === 'CASH');
  const photo = op.motorcycle.photoUrl.replace(/^\/api/, '');
  const payment = s.sections.payments.find(p => p.operationId === op.id); receipt = payment.receiptUrl.replace(/^\/api/, '');
  const own = await request(photo, undefined, a); assert.equal(own.status, 200); assert.match(own.headers.get('content-type'), /image\/png/); assert.match(own.headers.get('cache-control'), /no-store/);
  for (const session of [b, empty]) { assert.equal((await request(photo, undefined, session)).status, 404); assert.equal((await request(receipt, undefined, session)).status, 404); }
  for (const session of [null, admin]) { assert.equal((await request(photo, undefined, session)).status, 401); assert.equal((await request(receipt, undefined, session)).status, 401); }
  assert.equal((await request(`/client-auth/operations/${cashSale.sale.id}/photo`, undefined, a)).status, 404);
  assert.equal((await request(`/sales/checks/${randomUUID()}/photo`, undefined, a)).status, 401);
});

test('Etapa 9: recibo real descargable, escape HTML y ausencia de datos bancarios', async () => {
  const r = await request(`${receipt}?download=1`, undefined, a); assert.equal(r.status, 200);
  assert.match(r.headers.get('content-disposition'), /attachment.*\.html/); assert.match(r.headers.get('content-security-policy'), /default-src 'none'/); assert.match(r.headers.get('cache-control'), /no-store/);
  assert.match(r.data, /Recibo interno/); assert.match(r.data, /Ana/); assert.match(r.data, /no válido como factura fiscal/);
  assert.ok(!r.data.includes(a.record.id)); assert.ok(!r.data.includes(ars.id)); assert.ok(!r.data.includes('NOTA-ADMIN-SECRETA'));
  const injected = '<img src=x onerror=alert(1)>';
  await db.client.update({ where: { id: a.record.id }, data: { lastName: injected } });
  try {
    const escaped = await request(receipt, undefined, a);
    assert.equal(escaped.status, 200); assert.ok(!escaped.data.includes(injected)); assert.match(escaped.data, /&lt;img src=x onerror=alert\(1\)&gt;/);
  } finally { await db.client.update({ where: { id: a.record.id }, data: { lastName: a.record.lastName } }); }
});

test('Etapa 9: pago parcial vencido y su aplicación a la cuota', async () => {
  ok(await write(`/sales/${financed.sale.id}/payments`, pay('100', 'ARS', { installmentId: financed.installments[0].id })));
  const s = await summary(a), i = s.sections.installments.find(i => i.operationLabel === `${financed.motorcycle.brand} ${financed.motorcycle.model}` && i.number === 1);
  assert.equal(i.status, 'PARTIALLY_PAID'); assert.equal(i.overdue, true); assert.equal(i.paidAmount, 100); assert.equal(i.balance, 300); assert.equal(i.surchargeAmount, 0);
  assert.equal(s.totals[0].pending, 700); assert.equal(s.totals[0].overdueAmount, 300);
  assert.ok(s.sections.payments.some(p => p.amount === 100 && p.installmentNumbers.includes(1)));
});

test('Etapa 9: cheque pendiente no es abonado, acreditación actualiza una vez y habilita recibo', async () => {
  const r = ok(await write(`/sales/${financed.sale.id}/payments`, pay('300', 'ARS', { method: 'CHECK', accountId: wallet.id, installmentId: financed.installments[0].id, checkNumber: randomUUID(), checkBank: 'BANCO-SENSIBLE', checkDueDate: day(), checkPhotoData: image })));
  pendingCheck = r.payments.find(p => p.status === 'PENDING_COLLECTION');
  let s = await summary(a), p = s.sections.payments.find(p => p.status === 'PENDING_COLLECTION');
  assert.equal(s.totals[0].pending, 700); assert.equal(p.receiptUrl, null); assert.equal(p.checkStatus, 'PENDING'); assert.ok(!JSON.stringify(s).includes('BANCO-SENSIBLE'));
  assert.equal((await request(`/client-auth/payments/${p.id}/receipt`, undefined, a)).status, 404);
  const check = await db.check.findUniqueOrThrow({ where: { paymentId: pendingCheck.id } });
  ok(await write(`/finance/checks/${check.id}/status`, { status: 'CLEARED', settlementAccountId: bank.id }));
  ok(await write(`/finance/checks/${check.id}/status`, { status: 'CLEARED', settlementAccountId: bank.id }));
  s = await summary(a); p = s.sections.payments.find(x => x.amount === 300);
  assert.equal(s.totals[0].pending, 400); assert.equal(p.status, 'CONFIRMED'); assert.ok(p.receiptUrl);
  assert.equal(s.sections.operations.find(o => o.type === 'FINANCED' && o.currency === 'ARS').paidInstallments, 1);
});

test('Etapa 9: reversión conserva historial, restituye deuda e invalida recibo', async () => {
  const before = await summary(a), p = before.sections.payments.find(p => p.amount === 300); const url = p.receiptUrl.replace(/^\/api/, '');
  ok(await write(`/sales/payments/${pendingCheck.id}/void`, { reason: 'Prueba portal reversión' }), 200);
  const s = await summary(a); assert.equal(s.totals[0].pending, 700); assert.equal(s.sections.payments.find(x => x.id === p.id).status, 'VOIDED');
  assert.equal((await request(url, undefined, a)).status, 404);
  // La anulación exige revertir primero el cobro de contado.
  ok(await write(`/sales/payments/${cashSale.payments[0].id}/void`, { reason: 'Reversión previa a anular la compra' }), 200);
  ok(await write(`/sales/${cashSale.sale.id}/cancel`, { reason: 'Compra anulada en prueba' }), 200);
  assert.equal((await request(receipt, undefined, a)).status, 404); assert.ok((await summary(a)).sections.operations.some(o => o.status === 'CANCELLED'));
});

test('Etapa 9: recargos solo registrados, lecturas no modifican dinero ni conciliaciones', async () => {
  await db.saleInstallment.update({ where: { id: financed.installments[1].id }, data: { surchargeAmount: '12.50', totalAmount: '412.50' } });
  const count = await db.financialMovement.count();
  for (let n = 0; n < 3; n++) { const s = await summary(a); assert.equal(s.totals[0].pending, 712.5); assert.ok(s.sections.installments.some(i => i.surchargeAmount === 12.5)); }
  assert.equal(await db.financialMovement.count(), count);
  assert.equal(await db.payment.count({ where: { status: 'CONFIRMED', movements: { none: {} } } }), pendingAtStart);
});

test('Etapa 9: contacto configurable, CSRF, permisos y auditoría', async () => {
  const permission = await db.permission.findUniqueOrThrow({ where: { code: 'config.read' } });
  const role = await db.role.create({ data: { code: `P9_${randomUUID()}`, name: 'Consulta de configuración', permissions: { create: { permissionId: permission.id } } } });
  const email = `p9-${randomUUID()}@test.local`; await db.user.create({ data: { name: 'Consulta', email, roleId: role.id, passwordHash: await bcrypt.hash('PortalRead123!', 10) } });
  const r = await request('/auth/login', { email, password: 'PortalRead123!' }, null); ok(r); const readOnly = { cookie: r.cookies.map(c => c.split(';')[0]).join('; '), csrf: r.data.csrfToken };
  assert.equal((await request('/portal-settings', { whatsappNumber: '5491123456789' }, readOnly, 'PUT')).status, 403);
  assert.equal((await request('/portal-settings', { whatsappNumber: '5491123456789' }, a, 'PUT')).status, 401);
  assert.equal((await request('/portal-settings', { whatsappNumber: 'javascript:alert(1)' }, admin, 'PUT')).status, 400);
  assert.equal((await request('/portal-settings', { whatsappNumber: '5491123456789' }, { ...admin, csrf: '' }, 'PUT')).status, 403);
  ok(await request('/portal-settings', { whatsappNumber: '5491123456789' }, admin, 'PUT'), 200);
  assert.equal((await summary(a)).contact.whatsappUrl, 'https://wa.me/5491123456789');
  assert.ok(await db.auditLog.findFirst({ where: { action: 'PORTAL_SETTINGS_UPDATED' } }));
  ok(await request('/portal-settings', { whatsappNumber: '' }, admin, 'PUT'), 200); assert.equal((await summary(a)).contact.whatsappUrl, null);
});

test('Etapa 9: regeneración y revocación invalidan resumen, fotos y recibos existentes', async () => {
  const op = (await summary(a)).sections.operations.find(o => o.motorcycle.photoUrl);
  const regenerated = ok(await request(`/clients/${a.record.id}/access-code`, undefined, admin, 'POST'));
  assert.equal((await request('/client-auth/summary', undefined, a)).status, 401);
  assert.equal((await request(op.motorcycle.photoUrl.replace(/^\/api/, ''), undefined, a)).status, 401);
  const refreshed = await login(regenerated.code); assert.equal((await request('/client-auth/summary', undefined, refreshed)).status, 200);
  ok(await request(`/clients/${a.record.id}/access-code/revoke`, undefined, admin, 'POST'), 200);
  assert.equal((await request('/client-auth/summary', undefined, refreshed)).status, 401);
});
test.after(async () => db.$disconnect());
