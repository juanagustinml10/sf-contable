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
const createdUserIds = [];
const createdClientIds = [];
const createdSessionIds = [];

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

test('0. Backend y PostgreSQL disponibles', async () => {
  const health = await req('/health');
  assert.equal(health.status, 200);
  assert.equal(health.data.ok, true);
  await prisma.$queryRaw`SELECT 1`;
  assert.ok(ADMIN_EMAIL && ADMIN_PASSWORD, 'Configurar BOOTSTRAP_ADMIN_EMAIL y BOOTSTRAP_ADMIN_PASSWORD en backend/.env o variables de entorno.');
});

test('1. Login administrativo correcto + cookies HttpOnly', async () => {
  const r = await req('/auth/login', { method: 'POST', body: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD } });
  assert.equal(r.status, 201);
  assert.equal(r.data.user.role.code, 'ADMIN');
  assert.ok(r.cookies['sfm_admin_session']);
  assert.ok(r.data.csrfToken);
  adminCsrf = r.data.csrfToken;
  adminCookie = `sfm_admin_session=${r.cookies['sfm_admin_session']}; sfm_csrf=${r.cookies['sfm_csrf']}`;
  const setCookieLines = await (await fetch(`${BASE}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD }) })).headers.getSetCookie();
  assert.ok(setCookieLines.some((l) => l.includes('sfm_admin_session=') && l.toLowerCase().includes('httponly')));
});

test('2. Credenciales incorrectas y bloqueo por intentos repetidos', async () => {
  const email = `failtest_${Date.now()}@sfmotos.local`;
  const role = await prisma.role.findUnique({ where: { code: 'CONSULTA' } });
  const user = await prisma.user.create({
    data: {
      name: 'Test Fail',
      email,
      passwordHash: await bcrypt.hash('CorrectPass123!', 12),
      roleId: role.id,
    },
  });
  createdUserIds.push(user.id);

  for (let i = 0; i < 5; i++) {
    const r = await req('/auth/login', { method: 'POST', body: { email, password: 'WrongPass123!' } });
    assert.equal(r.status, 401);
  }
  const locked = await req('/auth/login', { method: 'POST', body: { email, password: 'CorrectPass123!' } });
  assert.equal(locked.status, 401);
  assert.match(locked.data.message, /bloqueada/i);
});

test('3. Recuperación de sesión (/auth/me)', async () => {
  const r = await req('/auth/me', { cookies: adminCookie });
  assert.equal(r.status, 200);
  assert.equal(r.data.user.email, ADMIN_EMAIL);
});

test('4. CSRF obligatorio en mutaciones admin', async () => {
  const r = await req('/users', {
    method: 'POST',
    cookies: adminCookie,
    body: { name: 'Sin CSRF', email: 'nocsrf@test.local', password: 'Password123!', roleId: (await prisma.role.findUnique({ where: { code: 'CONSULTA' } })).id },
  });
  assert.equal(r.status, 403);
  assert.match(r.data.message, /CSRF/i);
});

test('5. Acceso no autorizado sin sesión', async () => {
  const r = await req('/users');
  assert.equal(r.status, 401);
});

test('6. Roles y permisos: Consulta no puede crear usuarios; Empleado solo acceso autorizado', async () => {
  const suffix = Date.now();
  const roles = {
    EMPLEADO: await prisma.role.findUnique({ where: { code: 'EMPLEADO' } }),
    CONSULTA: await prisma.role.findUnique({ where: { code: 'CONSULTA' } }),
  };
  const hash = await bcrypt.hash('RolePass123!', 12);
  const employee = await prisma.user.create({ data: { name: 'Emp', email: `emp_${suffix}@test.local`, passwordHash: hash, roleId: roles.EMPLEADO.id } });
  const consulta = await prisma.user.create({ data: { name: 'Cons', email: `cons_${suffix}@test.local`, passwordHash: hash, roleId: roles.CONSULTA.id } });
  createdUserIds.push(employee.id, consulta.id);

  async function loginAs(email) {
    const r = await req('/auth/login', { method: 'POST', body: { email, password: 'RolePass123!' } });
    return `sfm_admin_session=${r.cookies['sfm_admin_session']}; sfm_csrf=${r.cookies['sfm_csrf']}`;
  }
  const empCookie = await loginAs(employee.email);
  const consCookie = await loginAs(consulta.email);

  const denied = await req('/users', { method: 'POST', cookies: consCookie, csrf: (await req('/auth/me', { cookies: consCookie })).data.csrfToken, body: { name: 'X', email: `x_${suffix}@test.local`, password: 'Password123!', roleId: roles.CONSULTA.id } });
  assert.equal(denied.status, 403);

  const allowedClients = await req('/clients', { cookies: empCookie });
  assert.equal(allowedClients.status, 200);
  const deniedClientsAccess = await req('/users/roles', { cookies: empCookie });
  assert.equal(deniedClientsAccess.status, 403);
});

test('7. Administración de usuarios y protección del último admin', async () => {
  const role = await prisma.role.findUnique({ where: { code: 'CONSULTA' } });
  const email = `newuser_${Date.now()}@test.local`;
  const created = await req('/users', {
    method: 'POST', cookies: adminCookie, csrf: adminCsrf,
    body: { name: 'Nuevo Usuario', email, password: 'InitialPass123!', roleId: role.id },
  });
  assert.equal(created.status, 201);
  createdUserIds.push(created.data.id);

  const updated = await req(`/users/${created.data.id}`, {
    method: 'PATCH', cookies: adminCookie, csrf: adminCsrf,
    body: { name: 'Nombre Editado', status: 'INACTIVE' },
  });
  assert.equal(updated.status, 200);
  assert.equal(updated.data.status, 'INACTIVE');

  const reset = await req(`/users/${created.data.id}/reset-password`, {
    method: 'POST', cookies: adminCookie, csrf: adminCsrf,
    body: { newPassword: 'NewPass123!' },
  });
  assert.equal(reset.status, 200);

  // No se puede desactivar ni quitar rol al último admin activo
  const admin = await prisma.user.findUnique({ where: { email: ADMIN_EMAIL }, include: { role: true } });
  const deactivate = await req(`/users/${admin.id}`, {
    method: 'PATCH', cookies: adminCookie, csrf: adminCsrf,
    body: { status: 'INACTIVE' },
  });
  assert.equal(deactivate.status, 400);
  assert.match(deactivate.data.message, /último administrador/i);
});

test('8. Portal cliente: código de 12 dígitos, rechazo, aislamiento y revocación', async () => {
  const email = `portal_${Date.now()}@test.local`;
  const created = await req('/clients', {
    method: 'POST', cookies: adminCookie, csrf: adminCsrf,
    body: {
      firstName: 'Ana', lastName: 'Prueba', email,
      documentNumber: `3${String(Date.now()).slice(-9)}`, phone: '1122334455', address: 'Calle Falsa 123',
    },
  });
  assert.equal(created.status, 201);
  const clientA = created.data.client;
  const codeA = created.data.accessCode;
  createdClientIds.push(clientA.id);
  assert.match(codeA, /^\d{12}$/);

  const created2 = await req('/clients', {
    method: 'POST', cookies: adminCookie, csrf: adminCsrf,
    body: {
      firstName: 'Luis', lastName: 'Otro', email: `portal2_${Date.now()}@test.local`,
      documentNumber: `4${String(Date.now()).slice(-9)}`, phone: '1122334466', address: 'Calle Falsa 456',
    },
  });
  const clientB = created2.data.client;
  createdClientIds.push(clientB.id);

  // Código incorrecto
  const bad = await req('/client-auth/login', { method: 'POST', body: { code: '000000000000' } });
  assert.equal(bad.status, 401);
  // Formato inválido
  const invalid = await req('/client-auth/login', { method: 'POST', body: { code: '123' } });
  assert.equal(invalid.status, 400);

  // Login correcto
  const ok = await req('/client-auth/login', { method: 'POST', body: { code: codeA } });
  assert.equal(ok.status, 201);
  const clientCookie = `sfm_client_session=${ok.cookies['sfm_client_session']}; sfm_csrf_client=${ok.cookies['sfm_csrf_client']}`;
  assert.ok(!JSON.stringify(ok.data).includes(codeA), 'El código no debe aparecer en la respuesta');

  const me = await req('/client-auth/me', { cookies: clientCookie });
  assert.equal(me.status, 200);
  assert.equal(me.data.client.firstName, clientA.firstName);
  assert.equal(me.data.client.id, undefined); // Etapa 9: no internal identifiers in client responses.
  assert.ok(!JSON.stringify(me.data).includes(clientB.id));

  // El portal no debe aceptar sesión administrativa
  const crossAdmin = await req('/client-auth/me', { cookies: adminCookie });
  assert.equal(crossAdmin.status, 401);

  // Logout y rechazo posterior
  const logout = await req('/client-auth/logout', { method: 'POST', cookies: clientCookie, csrf: ok.data.csrfToken });
  assert.equal(logout.status, 200);
  const afterLogout = await req('/client-auth/me', { cookies: clientCookie });
  assert.equal(afterLogout.status, 401);

  // Regenerar código invalida el anterior
  const regen = await req(`/clients/${clientA.id}/access-code`, { method: 'POST', cookies: adminCookie, csrf: adminCsrf });
  assert.equal(regen.status, 201);
  assert.notEqual(regen.data.code, codeA);
  const oldCodeLogin = await req('/client-auth/login', { method: 'POST', body: { code: codeA } });
  assert.equal(oldCodeLogin.status, 401);

  // Revocar acceso
  const revoke = await req(`/clients/${clientA.id}/access-code/revoke`, { method: 'POST', cookies: adminCookie, csrf: adminCsrf });
  assert.equal(revoke.status, 200);
  const revokedLogin = await req('/client-auth/login', { method: 'POST', body: { code: regen.data.code } });
  assert.equal(revokedLogin.status, 401);
});

test('9. Expiración y cierre de sesión administrativa', async () => {
  const admin = await prisma.user.findUnique({ where: { email: ADMIN_EMAIL } });
  const token = randomBytes(48).toString('base64url');
  const session = await prisma.session.create({
    data: {
      userId: admin.id,
      tokenHash: createHash('sha256').update(token).digest('hex'),
      csrfTokenHash: createHash('sha256').update('x').digest('hex'),
      expiresAt: new Date(Date.now() - 1000),
    },
  });
  createdSessionIds.push(session.id);
  const expired = await req('/auth/me', { cookies: `sfm_admin_session=${token}` });
  assert.equal(expired.status, 401);

  // Cerrar sesión válida
  const login = await req('/auth/login', { method: 'POST', body: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD } });
  const c = `sfm_admin_session=${login.cookies['sfm_admin_session']}; sfm_csrf=${login.cookies['sfm_csrf']}`;
  const out = await req('/auth/logout', { method: 'POST', cookies: c, csrf: login.data.csrfToken });
  assert.equal(out.status, 200);
  const me = await req('/auth/me', { cookies: c });
  assert.equal(me.status, 401);
});

test('10. Auditoría registra eventos sin exponer secretos', async () => {
  const logs = await prisma.auditLog.findMany({ orderBy: { createdAt: 'desc' }, take: 50 });
  const actions = new Set(logs.map((l) => l.action));
  assert.ok(actions.has('AUTH_LOGIN_SUCCESS'));
  assert.ok(actions.has('AUTH_LOGIN_FAILED'));
  assert.ok(actions.has('USER_CREATED'));
  assert.ok(actions.has('CLIENT_PORTAL_LOGIN_SUCCESS'));
  const serialized = JSON.stringify(logs);
  assert.ok(!serialized.includes(ADMIN_PASSWORD));
  assert.ok(!serialized.includes('InitialPass123!'));
});

test('11. Protección contra intentos repetidos de acceso al portal (límite por IP)', async () => {
  // Se ejecuta al final para agotar deliberadamente la ventana del limitador por IP.
  let got429or403 = false;
  for (let i = 0; i < 15; i++) {
    const r = await req('/client-auth/login', { method: 'POST', body: { code: '999999999999' } });
    if (r.status === 401) continue;
    assert.equal(r.status, 403);
    assert.match(r.data.message, /Demasiados intentos/i);
    got429or403 = true;
    break;
  }
  assert.equal(got429or403, true, 'El limitador por IP debe bloquear tras intentos repetidos.');
});

test.after(async () => {
  if (createdSessionIds.length) await prisma.session.deleteMany({ where: { id: { in: createdSessionIds } } });
  if (createdClientIds.length) await prisma.client.deleteMany({ where: { id: { in: createdClientIds } } });
  if (createdUserIds.length) await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
  await prisma.$disconnect();
});
