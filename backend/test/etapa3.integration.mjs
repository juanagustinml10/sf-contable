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

let adminCookie = '';
let adminCsrf = '';
const createdClientIds = [];
const createdSupplierIds = [];
const createdUserIds = [];
let clientA, clientB, codeA, codeB, supplierA, supplierB;
let csrfByRole = {};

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
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  let data = null;
  try { data = await res.json(); } catch { data = null; }
  return { status: res.status, data, cookies: parseCookies(res) };
}

function dni(prefix) {
  return `${prefix}${String(Date.now()).slice(-6)}${String(randomBytes(2)[0] % 100).padStart(2, '0')}`;
}

function clientPayload(overrides = {}) {
  return {
    firstName: 'Martina',
    lastName: 'Gómez',
    documentNumber: dni('30'),
    phone: '11 5555-1234',
    address: 'Av. San Martín 1234',
    email: `martina_${Date.now()}_${randomBytes(2).toString('hex')}@test.local`,
    ...overrides,
  };
}

test('0. Entorno aislado y login ADMIN con acceso total', async () => {
  const health = await req('/health');
  assert.equal(health.status, 200);
  assert.equal(health.data.ok, true);
  assert.ok(ADMIN_EMAIL && ADMIN_PASSWORD);

  const login = await req('/auth/login', { method: 'POST', body: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD } });
  assert.equal(login.status, 201);
  assert.equal(login.data.user.role.code, 'ADMIN');
  adminCsrf = login.data.csrfToken;
  adminCookie = `sfm_admin_session=${login.cookies['sfm_admin_session']}; sfm_csrf=${login.cookies['sfm_csrf']}`;

  const perms = login.data.user.permissions || [];
  for (const code of ['clients.read', 'clients.write', 'clients.manage_access', 'suppliers.read', 'suppliers.write']) {
    assert.ok(perms.includes(code), `ADMIN debe tener el permiso ${code}`);
  }
});

test('1. Registro de clientes con DNI normalizado, código de 12 dígitos y validación', async () => {
  const payload = clientPayload({ documentNumber: ' 30.123.456 ', firstName: '  Martina  ' });
  const created = await req('/clients', { method: 'POST', cookies: adminCookie, csrf: adminCsrf, body: payload });
  assert.equal(created.status, 201);
  clientA = created.data.client;
  codeA = created.data.accessCode;
  createdClientIds.push(clientA.id);
  assert.match(codeA, /^\d{12}$/);
  assert.equal(clientA.documentNumber, '30123456');
  assert.equal(clientA.firstName, 'Martina');
  assert.equal(clientA.status, 'ACTIVE');
  assert.ok(clientA.publicCode.startsWith('CLI-'));
  assert.ok(clientA.createdAt);
  assert.equal(clientA.accessCodeActive, true);

  const invalidDni = await req('/clients', {
    method: 'POST', cookies: adminCookie, csrf: adminCsrf,
    body: clientPayload({ documentNumber: '123' }),
  });
  assert.equal(invalidDni.status, 400);

  const missingPhone = await req('/clients', {
    method: 'POST', cookies: adminCookie, csrf: adminCsrf,
    body: { ...clientPayload(), phone: undefined },
  });
  assert.equal(missingPhone.status, 400);
});

test('2. DNI duplicado impedido en alta y edición', async () => {
  const duplicate = await req('/clients', {
    method: 'POST', cookies: adminCookie, csrf: adminCsrf,
    body: clientPayload({ documentNumber: `${clientA.documentNumber}` }),
  });
  assert.equal(duplicate.status, 409);

  const second = await req('/clients', {
    method: 'POST', cookies: adminCookie, csrf: adminCsrf,
    body: clientPayload({
      firstName: 'Lautaro', lastName: 'Pereyra', documentNumber: dni('33'), phone: '11 6666-7890',
    }),
  });
  assert.equal(second.status, 201);
  clientB = second.data.client;
  codeB = second.data.accessCode;
  createdClientIds.push(clientB.id);

  const updateDuplicate = await req(`/clients/${clientB.id}`, {
    method: 'PATCH', cookies: adminCookie, csrf: adminCsrf,
    body: { documentNumber: clientA.documentNumber },
  });
  assert.equal(updateDuplicate.status, 409);

  const noCsrf = await req(`/clients/${clientB.id}`, {
    method: 'PATCH', cookies: adminCookie,
    body: { phone: '1122223333' },
  });
  assert.equal(noCsrf.status, 403);
});

test('3. Búsqueda por nombre, apellido, DNI y teléfono, filtros y paginación', async () => {
  const byName = await req('/clients?q=Martina', { cookies: adminCookie });
  assert.equal(byName.status, 200);
  assert.equal(byName.data.total, 1);
  assert.equal(byName.data.items[0].id, clientA.id);

  const byLastName = await req('/clients?lastName=Pereyra', { cookies: adminCookie });
  assert.equal(byLastName.data.total, 1);
  assert.equal(byLastName.data.items[0].id, clientB.id);

  const byDni = await req(`/clients?q=${clientA.documentNumber}`, { cookies: adminCookie });
  assert.equal(byDni.data.total, 1);
  assert.equal(byDni.data.items[0].id, clientA.id);

  const byPhone = await req('/clients?phone=5555', { cookies: adminCookie });
  assert.equal(byPhone.data.total, 1);
  assert.equal(byPhone.data.items[0].id, clientA.id);

  const page1 = await req('/clients?page=1&limit=1', { cookies: adminCookie });
  assert.equal(page1.data.items.length, 1);
  assert.ok(page1.data.totalPages >= 2);
  const page2 = await req('/clients?page=2&limit=1', { cookies: adminCookie });
  assert.equal(page2.data.items.length, 1);
  assert.notEqual(page1.data.items[0].id, page2.data.items[0].id);
});

test('4. Edición de datos personales y ficha sin importes inventados', async () => {
  const updated = await req(`/clients/${clientA.id}`, {
    method: 'PATCH', cookies: adminCookie, csrf: adminCsrf,
    body: { address: 'Nueva Dirección 987', phone: '1199998888' },
  });
  assert.equal(updated.status, 200);
  assert.equal(updated.data.address, 'Nueva Dirección 987');
  assert.equal(updated.data.phone, '1199998888');

  const detail = await req(`/clients/${clientA.id}`, { cookies: adminCookie });
  assert.equal(detail.status, 200);
  assert.equal(detail.data.client.id, clientA.id);
  assert.equal(detail.data.financialDataAvailable, false);
  assert.equal(detail.data.financialModulesPending, true);
  assert.deepEqual(detail.data.totalsByCurrency, []);
  assert.deepEqual(detail.data.motorcycles, []);
  assert.deepEqual(detail.data.operations, []);
  assert.deepEqual(detail.data.nextDueDates, []);
});

test('5. Portal: datos reales, aislamiento absoluto y secciones sin saldos demostrativos', async () => {
  const loginA = await req('/client-auth/login', { method: 'POST', body: { code: codeA } });
  assert.equal(loginA.status, 201);
  assert.match(loginA.data.csrfToken, /\S/);
  const cookieA = `sfm_client_session=${loginA.cookies['sfm_client_session']}; sfm_csrf_client=${loginA.cookies['sfm_csrf_client']}`;

  const meA = await req('/client-auth/me', { cookies: cookieA });
  assert.equal(meA.status, 200);
  assert.equal(meA.data.client.firstName, clientA.firstName);
  for (const field of ['id', 'publicCode', 'documentNumber', 'phone', 'address', 'createdAt']) assert.equal(meA.data.client[field], undefined); // Etapa 9: least data required by the portal.
  assert.equal(meA.data.client.accessCode, undefined);
  assert.equal(JSON.stringify(meA.data).includes(codeA), false);

  const summaryA = await req('/client-auth/summary', { cookies: cookieA });
  assert.equal(summaryA.status, 200);
  // Etapa 5: portal ya expone datos reales (sin saldos inventados). Para cliente sin operaciones debe estar vac?o.
  assert.equal(summaryA.data.financialModulesAvailable, true);
  assert.deepEqual(summaryA.data.sections.operations, []);
  assert.deepEqual(summaryA.data.sections.installments, []);
  assert.deepEqual(summaryA.data.sections.payments, []);
  assert.deepEqual(summaryA.data.sections.debts, []);

  const loginB = await req('/client-auth/login', { method: 'POST', body: { code: codeB } });
  assert.equal(loginB.status, 201);
  const cookieB = `sfm_client_session=${loginB.cookies['sfm_client_session']}; sfm_csrf_client=${loginB.cookies['sfm_csrf_client']}`;
  const meB = await req('/client-auth/me', { cookies: cookieB });
  assert.equal(meB.data.client.firstName, clientB.firstName);
  assert.equal(meB.data.client.id, undefined);
  assert.ok(!JSON.stringify(meB.data).includes(clientA.documentNumber));

  // Sesión de cliente no sirve para endpoints admin y viceversa
  assert.equal((await req('/clients', { cookies: cookieA })).status, 401);
  assert.equal((await req('/client-auth/me', { cookies: adminCookie })).status, 401);
  assert.equal((await req('/client-auth/summary')).status, 401);

  // Cierre de sesión del portal
  const logout = await req('/client-auth/logout', { method: 'POST', cookies: cookieA, csrf: loginA.data.csrfToken });
  assert.equal(logout.status, 200);
  assert.equal((await req('/client-auth/me', { cookies: cookieA })).status, 401);
});

test('6. Regeneración y revocación de código sin exponer códigos previos', async () => {
  const regen = await req(`/clients/${clientA.id}/access-code`, { method: 'POST', cookies: adminCookie, csrf: adminCsrf });
  assert.equal(regen.status, 201);
  assert.match(regen.data.code, /^\d{12}$/);
  assert.notEqual(regen.data.code, codeA);
  assert.equal((await req('/client-auth/login', { method: 'POST', body: { code: codeA } })).status, 401);

  const revoke = await req(`/clients/${clientA.id}/access-code/revoke`, { method: 'POST', cookies: adminCookie, csrf: adminCsrf });
  assert.equal(revoke.status, 200);
  assert.equal((await req('/client-auth/login', { method: 'POST', body: { code: regen.data.code } })).status, 401);

  const logs = await prisma.auditLog.findMany({
    where: { entityId: clientA.id, action: { in: ['CLIENT_ACCESS_CODE_REGENERATED', 'CLIENT_ACCESS_CODE_REVOKED'] } },
  });
  assert.ok(logs.length >= 2);
  assert.equal(JSON.stringify(logs).includes(regen.data.code), false);
  assert.equal(JSON.stringify(logs).includes(codeA), false);
});

test('7. Archivado de cliente conserva historial, revoca código/sesiones y reactivación no rehabilita portal', async () => {
  const login = await req('/client-auth/login', { method: 'POST', body: { code: codeB } });
  assert.equal(login.status, 201);
  const cookieB = `sfm_client_session=${login.cookies['sfm_client_session']}; sfm_csrf_client=${login.cookies['sfm_csrf_client']}`;

  const archived = await req(`/clients/${clientB.id}/archive`, { method: 'POST', cookies: adminCookie, csrf: adminCsrf });
  assert.equal(archived.status, 200);
  assert.equal(archived.data.status, 'INACTIVE');

  assert.equal((await req('/client-auth/me', { cookies: cookieB })).status, 401);
  assert.equal((await req('/client-auth/login', { method: 'POST', body: { code: codeB } })).status, 401);

  const inactive = await req('/clients?status=INACTIVE', { cookies: adminCookie });
  assert.equal(inactive.data.items.some((c) => c.id === clientB.id), true);
  const detail = await req(`/clients/${clientB.id}`, { cookies: adminCookie });
  assert.equal(detail.status, 200);
  assert.equal(detail.data.client.archivedAt !== null, true);

  const restored = await req(`/clients/${clientB.id}/restore`, { method: 'POST', cookies: adminCookie, csrf: adminCsrf });
  assert.equal(restored.status, 200);
  assert.equal(restored.data.status, 'ACTIVE');
  assert.equal(restored.data.archivedAt, null);
  assert.equal((await req('/client-auth/login', { method: 'POST', body: { code: codeB } })).status, 401);
});

test('8. Proveedores: alta con campos opcionales, CUIT duplicado, búsqueda, paginación y edición', async () => {
  const created = await req('/suppliers', {
    method: 'POST', cookies: adminCookie, csrf: adminCsrf,
    body: { name: 'Agencia Motos del Sur', cuit: '30-12345678-9', phone: '11 4444-5555' },
  });
  assert.equal(created.status, 201);
  supplierA = created.data;
  createdSupplierIds.push(supplierA.id);
  assert.equal(supplierA.cuit, '30123456789');
  assert.equal(supplierA.isActive, true);
  assert.equal(supplierA.address, null);

  // Solo nombre y teléfono son obligatorios
  const minimal = await req('/suppliers', {
    method: 'POST', cookies: adminCookie, csrf: adminCsrf,
    body: { name: 'Distribuidora Norte', phone: '1122229999' },
  });
  assert.equal(minimal.status, 201);
  supplierB = minimal.data;
  createdSupplierIds.push(supplierB.id);
  assert.equal(supplierB.cuit, null);

  const duplicateCuit = await req('/suppliers', {
    method: 'POST', cookies: adminCookie, csrf: adminCsrf,
    body: { name: 'Otro', phone: '1133334444', cuit: '30123456789' },
  });
  assert.equal(duplicateCuit.status, 409);

  const invalidCuit = await req('/suppliers', {
    method: 'POST', cookies: adminCookie, csrf: adminCsrf,
    body: { name: 'Otro', phone: '1133334444', cuit: '123' },
  });
  assert.equal(invalidCuit.status, 400);

  const byName = await req('/suppliers?q=Sur', { cookies: adminCookie });
  assert.equal(byName.data.total, 1);
  assert.equal(byName.data.items[0].id, supplierA.id);

  const byCuit = await req('/suppliers?q=30123456789', { cookies: adminCookie });
  assert.equal(byCuit.data.total, 1);

  const paged = await req('/suppliers?page=1&limit=1', { cookies: adminCookie });
  assert.equal(paged.data.items.length, 1);
  assert.ok(paged.data.totalPages >= 2);

  const updated = await req(`/suppliers/${supplierA.id}`, {
    method: 'PATCH', cookies: adminCookie, csrf: adminCsrf,
    body: { email: 'ventas@agencia.test', contactName: 'Carlos', notes: 'Entrega los lunes', address: 'Ruta 9 Km 20' },
  });
  assert.equal(updated.status, 200);
  assert.equal(updated.data.contactName, 'Carlos');
  assert.equal(updated.data.email, 'ventas@agencia.test');
});

test('9. Ficha de proveedor preparada sin movimientos financieros inventados y archivado/restauración', async () => {
  const detail = await req(`/suppliers/${supplierA.id}`, { cookies: adminCookie });
  assert.equal(detail.status, 200);
  assert.equal(detail.data.financialModulePending, false); // Etapa 7: integrado, conserva ficha vacía sin inventar movimientos.
  assert.deepEqual(detail.data.totalsByCurrency, []);
  assert.deepEqual(detail.data.motorcyclesPurchased, []);
  assert.deepEqual(detail.data.paymentsMade, []);
  assert.deepEqual(detail.data.nextDueDates, []);

  const archived = await req(`/suppliers/${supplierA.id}/archive`, { method: 'POST', cookies: adminCookie, csrf: adminCsrf });
  assert.equal(archived.status, 200);
  assert.equal(archived.data.isActive, false);
  assert.equal((await req('/suppliers?status=INACTIVE', { cookies: adminCookie })).data.items.some((s) => s.id === supplierA.id), true);
  assert.equal((await req(`/suppliers/${supplierA.id}`, { cookies: adminCookie })).status, 200);

  const restored = await req(`/suppliers/${supplierA.id}/restore`, { method: 'POST', cookies: adminCookie, csrf: adminCsrf });
  assert.equal(restored.status, 200);
  assert.equal(restored.data.isActive, true);
  assert.equal(restored.data.archivedAt, null);
});

test('10. Permisos por rol en clientes y proveedores', async () => {
  const suffix = Date.now();
  const roles = {
    EMPLEADO: await prisma.role.findUnique({ where: { code: 'EMPLEADO' } }),
    CONSULTA: await prisma.role.findUnique({ where: { code: 'CONSULTA' } }),
  };
  const hash = await bcrypt.hash('RolePass123!', 12);
  const employee = await prisma.user.create({ data: { name: 'Emp E3', email: `emp3_${suffix}@test.local`, passwordHash: hash, roleId: roles.EMPLEADO.id } });
  const consulta = await prisma.user.create({ data: { name: 'Cons E3', email: `cons3_${suffix}@test.local`, passwordHash: hash, roleId: roles.CONSULTA.id } });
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

  // EMPLEADO: lectura y escritura de clientes y proveedores
  assert.equal((await req('/clients', { cookies: empCookie })).status, 200);
  assert.equal((await req('/suppliers', { cookies: empCookie })).status, 200);
  const empSupplier = await req('/suppliers', {
    method: 'POST', cookies: empCookie, csrf: csrfByRole[employee.email],
    body: { name: 'Proveedor Empleado', phone: '1144443333' },
  });
  assert.equal(empSupplier.status, 201);
  createdSupplierIds.push(empSupplier.data.id);
  const empClient = await req('/clients', {
    method: 'POST', cookies: empCookie, csrf: csrfByRole[employee.email],
    body: clientPayload({ firstName: 'Emilia', lastName: 'Rojas' }),
  });
  assert.equal(empClient.status, 201);
  createdClientIds.push(empClient.data.client.id);
  assert.equal((await req(`/clients/${empClient.data.client.id}/access-code`, { method: 'POST', cookies: empCookie, csrf: csrfByRole[employee.email] })).status, 201);

  // CONSULTA: solo lectura
  assert.equal((await req('/clients', { cookies: consCookie })).status, 200);
  assert.equal((await req('/suppliers', { cookies: consCookie })).status, 200);
  assert.equal((await req('/clients', {
    method: 'POST', cookies: consCookie, csrf: csrfByRole[consulta.email], body: clientPayload(),
  })).status, 403);
  assert.equal((await req('/suppliers', {
    method: 'POST', cookies: consCookie, csrf: csrfByRole[consulta.email], body: { name: 'Denegado', phone: '1111111111' },
  })).status, 403);
  assert.equal((await req(`/clients/${clientA.id}/archive`, { method: 'POST', cookies: consCookie, csrf: csrfByRole[consulta.email] })).status, 403);
  assert.equal((await req(`/suppliers/${supplierA.id}/archive`, { method: 'POST', cookies: consCookie, csrf: csrfByRole[consulta.email] })).status, 403);
  assert.equal((await req(`/clients/${clientA.id}/access-code`, { method: 'POST', cookies: consCookie, csrf: csrfByRole[consulta.email] })).status, 403);

  // Sin sesión
  assert.equal((await req('/clients')).status, 401);
  assert.equal((await req('/suppliers')).status, 401);
});

test('11. Auditoría de operaciones Etapa 3 sin exponer secretos ni códigos', async () => {
  const actions = new Set((await prisma.auditLog.findMany({ orderBy: { createdAt: 'desc' }, take: 200 })).map((l) => l.action));
  for (const action of [
    'CLIENT_CREATED', 'CLIENT_UPDATED', 'CLIENT_ARCHIVED', 'CLIENT_REACTIVATED',
    'CLIENT_ACCESS_CODE_REGENERATED', 'CLIENT_ACCESS_CODE_REVOKED',
    'SUPPLIER_CREATED', 'SUPPLIER_UPDATED', 'SUPPLIER_ARCHIVED', 'SUPPLIER_REACTIVATED',
  ]) {
    assert.ok(actions.has(action), `Falta el evento de auditoría ${action}`);
  }

  const serialized = JSON.stringify(await prisma.auditLog.findMany({ take: 200 }));
  assert.equal(serialized.includes(ADMIN_PASSWORD), false);
  assert.equal(serialized.includes('RolePass123!'), false);
  assert.equal(serialized.includes(codeA || '___'), false);
  assert.equal(serialized.includes(codeB || '___'), false);
});

test.after(async () => {
  if (createdSupplierIds.length) await prisma.supplier.deleteMany({ where: { id: { in: createdSupplierIds } } });
  if (createdClientIds.length) await prisma.client.deleteMany({ where: { id: { in: createdClientIds } } });
  if (createdUserIds.length) await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
  await prisma.$disconnect();
});
