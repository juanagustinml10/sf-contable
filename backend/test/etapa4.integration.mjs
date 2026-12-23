import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

const BASE = process.env.TEST_API_BASE || 'http://localhost:3001/api';
const prisma = new PrismaClient();

function localEnv(key) {
  if (process.env[key]) return process.env[key];
  try {
    const envPath = resolve(dirname(fileURLToPath(import.meta.url)), '../.env');
    const line = readFileSync(envPath, 'utf8').split(/\r?\n/).find((l) => l.trim().startsWith(`${key}=`));
    return line ? line.slice(line.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '') : '';
  } catch {
    return '';
  }
}

const ADMIN_EMAIL = process.env.TEST_ADMIN_EMAIL || localEnv('BOOTSTRAP_ADMIN_EMAIL');
const ADMIN_PASSWORD = process.env.TEST_ADMIN_PASSWORD || localEnv('BOOTSTRAP_ADMIN_PASSWORD');
const TINY_PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

let adminCookie = '';
let adminCsrf = '';
const createdMotorcycleIds = [];
const createdSupplierIds = [];
const createdUserIds = [];
const csrfByRole = {};
let supplierA, supplierB, motoA, motoB, motoUnknownCost;
let chassisA, engineA;

function parseCookies(res) {
  const raw = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
  const map = {};
  for (const line of raw) {
    const [kv] = line.split(';');
    const idx = kv.indexOf('=');
    if (idx !== -1) map[kv.slice(0, idx).trim()] = kv.slice(idx + 1).trim();
  }
  return map;
}

async function req(path, { method = 'GET', body, cookies = '', csrf = '' } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (cookies) headers['Cookie'] = cookies;
  if (csrf) headers['x-csrf-token'] = csrf;
  const res = await fetch(`${BASE}${path}`, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
  let data = null;
  try { data = await res.json(); } catch { data = null; }
  return { status: res.status, data, cookies: parseCookies(res) };
}

async function getPhoto(path, cookies = '') {
  const headers = cookies ? { Cookie: cookies } : {};
  const res = await fetch(`${BASE}${path}`, { headers });
  const bytes = new Uint8Array(await res.arrayBuffer());
  return { status: res.status, contentType: res.headers.get('content-type'), bytes };
}

function uniqueNum(prefix) {
  return `${prefix}${String(Date.now()).slice(-7)}${String(randomBytes(2)[0] % 100).padStart(2, '0')}`;
}

function motoPayload(overrides = {}) {
  return {
    brand: 'Honda',
    model: 'Titan 150',
    year: 2025,
    color: 'Negro',
    displacement: '150cc',
    chassisNumber: uniqueNum('9'),
    engineNumber: uniqueNum('E'),
    entryDate: '2026-12-20',
    purchasePrice: '1200000.50',
    salePrice: '1650000',
    currency: 'ARS',
    ...overrides,
  };
}

test('0. Entorno aislado y login ADMIN con permisos de motos', async () => {
  const health = await req('/health');
  assert.equal(health.status, 200);
  assert.equal(health.data.ok, true);
  assert.ok(ADMIN_EMAIL && ADMIN_PASSWORD);

  const login = await req('/auth/login', { method: 'POST', body: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD } });
  assert.equal(login.status, 201);
  adminCsrf = login.data.csrfToken;
  adminCookie = `sfm_admin_session=${login.cookies['sfm_admin_session']}; sfm_csrf=${login.cookies['sfm_csrf']}`;
  for (const perm of ['motorcycles.read', 'motorcycles.write']) {
    assert.ok(login.data.user.permissions.includes(perm), `Falta permiso ${perm}`);
  }

  const supA = await req('/suppliers', {
    method: 'POST', cookies: adminCookie, csrf: adminCsrf,
    body: { name: 'Agencia Etapa 4', phone: '11 5555-0001' },
  });
  assert.equal(supA.status, 201);
  supplierA = supA.data;
  createdSupplierIds.push(supplierA.id);

  const supB = await req('/suppliers', {
    method: 'POST', cookies: adminCookie, csrf: adminCsrf,
    body: { name: 'Importadora Norte', phone: '11 5555-0002' },
  });
  assert.equal(supB.status, 201);
  supplierB = supB.data;
  createdSupplierIds.push(supplierB.id);
});

test('1. Registro de motos con cǭdigo interno, proveedor, precio y sin movimientos financieros', async () => {
  const payload = motoPayload({ supplierId: supplierA.id, notes: 'Unidad de.showroom' });
  const created = await req('/motorcycles', { method: 'POST', cookies: adminCookie, csrf: adminCsrf, body: payload });
  assert.equal(created.status, 201);
  motoA = created.data;
  createdMotorcycleIds.push(motoA.id);
  chassisA = motoA.chassisNumber;
  engineA = motoA.engineNumber;
  assert.match(motoA.internalCode, /^MOT-\d{5}$/);
  assert.equal(motoA.status, 'AVAILABLE');
  assert.equal(motoA.purchasePrice, 1200000.5);
  assert.equal(motoA.salePrice, 1650000);
  assert.equal(motoA.currency, 'ARS');
  assert.equal(motoA.supplier?.id, supplierA.id);
  assert.equal(motoA.photoPath, undefined);
  assert.equal(motoA.hasPhoto, false);
  assert.equal(motoA.archivedAt, null);

  const second = await req('/motorcycles', {
    method: 'POST', cookies: adminCookie, csrf: adminCsrf,
    body: motoPayload({ brand: 'Yamaha', model: 'FZ 150', supplierId: supplierB.id, salePrice: '2300000', currency: 'USD', purchasePrice: undefined }),
  });
  assert.equal(second.status, 201);
  motoB = second.data;
  createdMotorcycleIds.push(motoB.id);
  assert.notEqual(motoB.internalCode, motoA.internalCode);
  assert.equal(motoB.purchasePrice, null, 'Costo desconocido no debe asumirse como cero');
  assert.equal(motoB.currency, 'USD');

  // Varias unidades de la misma marca/modelo son permitidas (sin chasis/motor opcional)
  const third = await req('/motorcycles', {
    method: 'POST', cookies: adminCookie, csrf: adminCsrf,
    body: motoPayload({ chassisNumber: null, engineNumber: null, purchasePrice: null }),
  });
  assert.equal(third.status, 201);
  motoUnknownCost = third.data;
  createdMotorcycleIds.push(motoUnknownCost.id);

  assert.equal(await prisma.financialMovement.count({ where: { motorcycleId: { in: createdMotorcycleIds } } }), 0);
  assert.equal(await prisma.purchase.count({ where: { motorcycleId: { in: createdMotorcycleIds } } }), 0);
  assert.equal(await prisma.sale.count({ where: { motorcycleId: { in: createdMotorcycleIds } } }), 0);
});

test('2. Validaciǭn de precios, moneda, fecha, campos y CSRF', async () => {
  const noCsrf = await req('/motorcycles', { method: 'POST', cookies: adminCookie, body: motoPayload() });
  assert.equal(noCsrf.status, 403);

  const noSalePrice = await req('/motorcycles', {
    method: 'POST', cookies: adminCookie, csrf: adminCsrf,
    body: { brand: 'Kawasaki', model: 'Ninja', currency: 'ARS' },
  });
  assert.equal(noSalePrice.status, 400);

  const zeroPrice = await req('/motorcycles', {
    method: 'POST', cookies: adminCookie, csrf: adminCsrf,
    body: motoPayload({ salePrice: '0' }),
  });
  assert.equal(zeroPrice.status, 400);

  const negativePrice = await req('/motorcycles', {
    method: 'POST', cookies: adminCookie, csrf: adminCsrf,
    body: motoPayload({ purchasePrice: '-10' }),
  });
  assert.equal(negativePrice.status, 400);

  const badCurrency = await req('/motorcycles', {
    method: 'POST', cookies: adminCookie, csrf: adminCsrf,
    body: motoPayload({ currency: 'EUR' }),
  });
  assert.equal(badCurrency.status, 400);

  const badDate = await req('/motorcycles', {
    method: 'POST', cookies: adminCookie, csrf: adminCsrf,
    body: motoPayload({ entryDate: 'no-es-fecha' }),
  });
  assert.equal(badDate.status, 400);

  const badSupplier = await req('/motorcycles', {
    method: 'POST', cookies: adminCookie, csrf: adminCsrf,
    body: motoPayload({ supplierId: '00000000-0000-4000-8000-000000000000' }),
  });
  assert.equal(badSupplier.status, 400);

  const manualSold = await req(`/motorcycles/${motoA.id}`, {
    method: 'PATCH', cookies: adminCookie, csrf: adminCsrf, body: { status: 'SOLD' },
  });
  assert.equal(manualSold.status, 400, 'El estado vendido no puede fijarse manualmente');
});

test('3. Ediciǭn de datos y precios de referencia con historial', async () => {
  const updated = await req(`/motorcycles/${motoA.id}`, {
    method: 'PATCH', cookies: adminCookie, csrf: adminCsrf,
    body: { color: 'Rojo', salePrice: '1700000', purchasePrice: '1250000', notes: 'Pintura renovada' },
  });
  assert.equal(updated.status, 200);
  assert.equal(updated.data.color, 'Rojo');
  assert.equal(updated.data.salePrice, 1700000);
  assert.equal(updated.data.purchasePrice, 1250000);
  assert.equal(updated.data.internalCode, motoA.internalCode);

  const removeCost = await req(`/motorcycles/${motoA.id}`, {
    method: 'PATCH', cookies: adminCookie, csrf: adminCsrf,
    body: { purchasePrice: null },
  });
  assert.equal(removeCost.status, 200);
  assert.equal(removeCost.data.purchasePrice, null);

  const restoreCost = await req(`/motorcycles/${motoA.id}`, {
    method: 'PATCH', cookies: adminCookie, csrf: adminCsrf,
    body: { purchasePrice: '1250000' },
  });
  assert.equal(restoreCost.status, 200);

  const detail = await req(`/motorcycles/${motoA.id}`, { cookies: adminCookie });
  assert.equal(detail.status, 200);
  assert.equal(detail.data.estimatedGrossProfit.amount, 450000);
  assert.equal(detail.data.estimatedGrossProfit.currency, 'ARS');
  assert.deepEqual(detail.data.additionalExpenses, []);
  assert.equal(detail.data.saleRelationReady, true);
  assert.ok(detail.data.history.length >= 4);
  assert.ok(detail.data.history.some((h) => h.action === 'MOTORCYCLE_CREATED'));
  assert.ok(detail.data.history.some((h) => h.action === 'MOTORCYCLE_UPDATED'));

  const unknownDetail = await req(`/motorcycles/${motoUnknownCost.id}`, { cookies: adminCookie });
  assert.equal(unknownDetail.data.estimatedGrossProfit, null);
});

test('4. Bǧsqueda, filtros, paginaciǭn e indicadores', async () => {
  const byBrand = await req('/motorcycles?q=Honda', { cookies: adminCookie });
  assert.equal(byBrand.status, 200);
  assert.ok(byBrand.data.total >= 2);

  const byChassis = await req(`/motorcycles?q=${chassisA}`, { cookies: adminCookie });
  assert.equal(byChassis.data.total, 1);
  assert.equal(byChassis.data.items[0].id, motoA.id);

  const byEngine = await req(`/motorcycles?q=${engineA}`, { cookies: adminCookie });
  assert.equal(byEngine.data.total, 1);
  assert.equal(byEngine.data.items[0].id, motoA.id);

  const bySupplier = await req(`/motorcycles?supplierId=${supplierB.id}`, { cookies: adminCookie });
  assert.equal(bySupplier.data.total, 1);
  assert.equal(bySupplier.data.items[0].id, motoB.id);

  const paged = await req('/motorcycles?page=1&limit=1', { cookies: adminCookie });
  assert.equal(paged.data.items.length, 1);
  assert.ok(paged.data.totalPages >= 3);

  const stats = paged.data.stats;
  assert.equal(stats.available, 3);
  assert.equal(stats.reserved, 0);
  assert.equal(stats.sold, 0);
  assert.equal(stats.availableWithUnknownCost, 2); // motoB + motoUnknownCost
  const arsCapital = stats.knownCapitalByCurrency.find((c) => c.currency === 'ARS');
  assert.equal(arsCapital.amount, 1250000);
  assert.equal(stats.knownCapitalByCurrency.some((c) => c.currency === 'USD'), false);
});

test('5. Reserva y liberaciǭn de reserva', async () => {
  const reserved = await req(`/motorcycles/${motoA.id}/reserve`, { method: 'POST', cookies: adminCookie, csrf: adminCsrf });
  assert.equal(reserved.status, 200);
  assert.equal(reserved.data.status, 'RESERVED');

  const doubleReserve = await req(`/motorcycles/${motoA.id}/reserve`, { method: 'POST', cookies: adminCookie, csrf: adminCsrf });
  assert.equal(doubleReserve.status, 400);

  const byStatus = await req('/motorcycles?status=RESERVED', { cookies: adminCookie });
  assert.equal(byStatus.data.total, 1);
  assert.equal(byStatus.data.items[0].id, motoA.id);

  const released = await req(`/motorcycles/${motoA.id}/release-reservation`, { method: 'POST', cookies: adminCookie, csrf: adminCsrf });
  assert.equal(released.status, 200);
  assert.equal(released.data.status, 'AVAILABLE');

  const releaseAgain = await req(`/motorcycles/${motoA.id}/release-reservation`, { method: 'POST', cookies: adminCookie, csrf: adminCsrf });
  assert.equal(releaseAgain.status, 400);
});

test('6. Prevenciǭn de duplicados en chasis y nǧmero de motor', async () => {
  const duplicateChassis = await req('/motorcycles', {
    method: 'POST', cookies: adminCookie, csrf: adminCsrf,
    body: motoPayload({ chassisNumber: chassisA }),
  });
  assert.equal(duplicateChassis.status, 409);

  const duplicateEngine = await req('/motorcycles', {
    method: 'POST', cookies: adminCookie, csrf: adminCsrf,
    body: motoPayload({ engineNumber: engineA }),
  });
  assert.equal(duplicateEngine.status, 409);

  const updateDuplicate = await req(`/motorcycles/${motoB.id}`, {
    method: 'PATCH', cookies: adminCookie, csrf: adminCsrf,
    body: { chassisNumber: chassisA },
  });
  assert.equal(updateDuplicate.status, 409);
});

test('7. Archivado, restauraciǭn y conservaciǭn del historial', async () => {
  const archived = await req(`/motorcycles/${motoB.id}/archive`, { method: 'POST', cookies: adminCookie, csrf: adminCsrf });
  assert.equal(archived.status, 200);
  assert.equal(archived.data.status, 'INACTIVE');

  const activeList = await req('/motorcycles?status=ACTIVE', { cookies: adminCookie });
  assert.equal(activeList.data.items.some((m) => m.id === motoB.id), false);
  const inactiveList = await req('/motorcycles?status=INACTIVE', { cookies: adminCookie });
  assert.equal(inactiveList.data.items.some((m) => m.id === motoB.id), true);

  const detail = await req(`/motorcycles/${motoB.id}`, { cookies: adminCookie });
  assert.equal(detail.status, 200);
  assert.ok(detail.data.motorcycle.archivedAt);
  assert.ok(detail.data.history.some((h) => h.action === 'MOTORCYCLE_ARCHIVED'));

  const editArchived = await req(`/motorcycles/${motoB.id}`, {
    method: 'PATCH', cookies: adminCookie, csrf: adminCsrf, body: { color: 'Azul' },
  });
  assert.equal(editArchived.status, 400);

  const restored = await req(`/motorcycles/${motoB.id}/restore`, { method: 'POST', cookies: adminCookie, csrf: adminCsrf });
  assert.equal(restored.status, 200);
  assert.equal(restored.data.status, 'AVAILABLE');
  assert.equal(restored.data.archivedAt, null);
});

test('8. Fotograf�?a protegida con acceso autorizado', async () => {
  const withPhoto = await req('/motorcycles', {
    method: 'POST', cookies: adminCookie, csrf: adminCsrf,
    body: motoPayload({ photoData: TINY_PNG }),
  });
  assert.equal(withPhoto.status, 201);
  const photoId = withPhoto.data.id;
  createdMotorcycleIds.push(photoId);
  assert.equal(withPhoto.data.hasPhoto, true);
  assert.equal(withPhoto.data.photoUrl, `/motorcycles/${photoId}/photo`);
  assert.equal(withPhoto.data.photoPath, undefined);

  const anonymous = await getPhoto(`/motorcycles/${photoId}/photo`);
  assert.equal(anonymous.status, 401);

  const authorized = await getPhoto(`/motorcycles/${photoId}/photo`, adminCookie);
  assert.equal(authorized.status, 200);
  assert.equal(authorized.contentType, 'image/png');
  assert.equal(authorized.bytes[0], 0x89);
  assert.equal(authorized.bytes[1], 0x50);

  const remove = await req(`/motorcycles/${photoId}`, {
    method: 'PATCH', cookies: adminCookie, csrf: adminCsrf, body: { photoData: null },
  });
  assert.equal(remove.status, 200);
  assert.equal(remove.data.hasPhoto, false);
  assert.equal((await getPhoto(`/motorcycles/${photoId}/photo`, adminCookie)).status, 404);
});

test('9. Permisos por rol para catǭlogo interno', async () => {
  const suffix = Date.now();
  const roles = {
    EMPLEADO: await prisma.role.findUnique({ where: { code: 'EMPLEADO' } }),
    CONSULTA: await prisma.role.findUnique({ where: { code: 'CONSULTA' } }),
  };
  const hash = await bcrypt.hash('RolePass123!', 12);
  const employee = await prisma.user.create({ data: { name: 'Emp E4', email: `emp4_${suffix}@test.local`, passwordHash: hash, roleId: roles.EMPLEADO.id } });
  const consulta = await prisma.user.create({ data: { name: 'Cons E4', email: `cons4_${suffix}@test.local`, passwordHash: hash, roleId: roles.CONSULTA.id } });
  createdUserIds.push(employee.id, consulta.id);

  async function loginAs(email) {
    const r = await req('/auth/login', { method: 'POST', body: { email, password: 'RolePass123!' } });
    assert.equal(r.status, 201);
    const cookie = `sfm_admin_session=${r.cookies['sfm_admin_session']}; sfm_csrf=${r.cookies['sfm_csrf']}`;
    const me = await req('/auth/me', { cookies: cookie });
    csrfByRole[email] = me.data.csrfToken;
    return cookie;
  }
  const empCookie = await loginAs(employee.email);
  const consCookie = await loginAs(consulta.email);

  assert.equal((await req('/motorcycles', { cookies: empCookie })).status, 200);
  assert.equal((await req(`/motorcycles/${motoA.id}`, { cookies: empCookie })).status, 200);
  const empCreate = await req('/motorcycles', {
    method: 'POST', cookies: empCookie, csrf: csrfByRole[employee.email], body: motoPayload(),
  });
  assert.equal(empCreate.status, 201);
  createdMotorcycleIds.push(empCreate.data.id);

  assert.equal((await req('/motorcycles', { cookies: consCookie })).status, 200);
  assert.equal((await req('/motorcycles', {
    method: 'POST', cookies: consCookie, csrf: csrfByRole[consulta.email], body: motoPayload(),
  })).status, 403);
  assert.equal((await req(`/motorcycles/${motoA.id}/reserve`, {
    method: 'POST', cookies: consCookie, csrf: csrfByRole[consulta.email],
  })).status, 403);

  assert.equal((await req('/motorcycles')).status, 401);
  assert.equal((await req(`/motorcycles/${motoA.id}`)).status, 401);
});

test('10. Auditor�?a de motos sin exponer secretos', async () => {
  const actions = new Set((await prisma.auditLog.findMany({ orderBy: { createdAt: 'desc' }, take: 300 })).map((l) => l.action));
  for (const action of [
    'MOTORCYCLE_CREATED', 'MOTORCYCLE_UPDATED', 'MOTORCYCLE_ARCHIVED',
    'MOTORCYCLE_REACTIVATED', 'MOTORCYCLE_RESERVED', 'MOTORCYCLE_RESERVATION_RELEASED',
  ]) {
    assert.ok(actions.has(action), `Falta evento de auditor�?a ${action}`);
  }
  const serialized = JSON.stringify(await prisma.auditLog.findMany({ take: 300 }));
  assert.equal(serialized.includes(ADMIN_PASSWORD), false);
  assert.equal(serialized.includes('RolePass123!'), false);
  assert.equal(serialized.includes(TINY_PNG), false);
});

test('11. Ausencia total de movimientos financieros involuntarios', async () => {
  const ids = createdMotorcycleIds;
  assert.equal(await prisma.financialMovement.count({ where: { motorcycleId: { in: ids } } }), 0);
  assert.equal(await prisma.purchase.count({ where: { motorcycleId: { in: ids } } }), 0);
  assert.equal(await prisma.accountPayable.count({ where: { description: { contains: 'Honda' } } }), 0);
  assert.equal(await prisma.sale.count({ where: { motorcycleId: { in: ids } } }), 0);
});

test('12. Fechas de calendario y campos obligatorios en altas y ediciones', async () => {
  const auth = { cookies: adminCookie, csrf: adminCsrf };
  for (const entryDate of [undefined, '2026-02-30', '2026-12-20T00:00:00Z']) {
    const result = await req('/motorcycles', { ...auth, method: 'POST', body: motoPayload({ entryDate }) });
    assert.equal(result.status, 400);
  }
  for (const body of [{ brand: null }, { model: ' ' }, { currency: null }, { salePrice: null }, { entryDate: null }, { currency: 'USD' }]) {
    const result = await req(`/motorcycles/${motoA.id}`, { ...auth, method: 'PATCH', body });
    assert.equal(result.status, 400, JSON.stringify(body));
  }
  assert.equal((await req('/motorcycles/invalid-id', { cookies: adminCookie })).status, 400);
});

test('13. Altas simultáneas, reserva única e historial atómico', async () => {
  const auth = { cookies: adminCookie, csrf: adminCsrf };
  const results = await Promise.all(Array.from({ length: 4 }, () =>
    req('/motorcycles', { ...auth, method: 'POST', body: motoPayload({ chassisNumber: null, engineNumber: null }) }),
  ));
  for (const result of results) {
    assert.equal(result.status, 201);
    createdMotorcycleIds.push(result.data.id);
  }
  assert.equal(new Set(results.map(({ data }) => data.internalCode)).size, results.length);
  const id = results[0].data.id;
  const reserves = await Promise.all(Array.from({ length: 3 }, () =>
    req(`/motorcycles/${id}/reserve`, { ...auth, method: 'POST' }),
  ));
  assert.deepEqual(reserves.map(({ status }) => status).sort(), [200, 400, 400]);
  const detail = await req(`/motorcycles/${id}`, { cookies: adminCookie });
  assert.equal(detail.data.history.filter(({ action }) => action === 'MOTORCYCLE_RESERVED').length, 1);
  assert.equal(detail.data.history.find(({ action }) => action === 'MOTORCYCLE_RESERVED').after.status, 'RESERVED');
});

test('14. Identificadores duplicados con diferencias de mayúsculas o espacios', async () => {
  const auth = { cookies: adminCookie, csrf: adminCsrf };
  for (const body of [
    { chassisNumber: `  ${chassisA.toLowerCase()} `, engineNumber: null },
    { chassisNumber: null, engineNumber: `  ${engineA.toLowerCase()} ` },
  ]) {
    assert.equal((await req('/motorcycles', { ...auth, method: 'POST', body: motoPayload(body) })).status, 409);
    assert.equal((await req(`/motorcycles/${motoB.id}`, { ...auth, method: 'PATCH', body })).status, 409);
  }
});

test.after(async () => {
  if (createdMotorcycleIds.length) {
    const rows = await prisma.motorcycle.findMany({ where: { id: { in: createdMotorcycleIds } }, select: { photoPath: true } });
    const fs = await import('node:fs/promises');
    for (const r of rows) {
      if (r.photoPath) await fs.unlink(resolve(process.env.MOTORCYCLE_PHOTO_DIR || 'storage/motorcycles', r.photoPath)).catch(() => {});
    }
    await prisma.motorcycle.deleteMany({ where: { id: { in: createdMotorcycleIds } } });
  }
  if (createdSupplierIds.length) await prisma.supplier.deleteMany({ where: { id: { in: createdSupplierIds } } });
  if (createdUserIds.length) await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
  await prisma.$disconnect();
});
