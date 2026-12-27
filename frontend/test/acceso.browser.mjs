/**
 * Rediseño /acceso: Chromium real, sin mocks de autenticación.
 * Prerrequisito: ejecutar `npm test` en backend para preparar la BD independiente.
 * Ejecutar desde frontend: node --test test/acceso.browser.mjs
 * No migra, limpia ni utiliza la BD operativa. Solo crea/archiva su cliente de prueba.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, expect, request } from '@playwright/test';

const frontend = fileURLToPath(new URL('../', import.meta.url));
const backend = fileURLToPath(new URL('../../backend/', import.meta.url));
const env = {};
for (const line of readFileSync(resolve(backend, '.env'), 'utf8').split(/\r?\n/)) {
  const match = /^([A-Z_]+)=(.*)$/.exec(line.trim());
  if (match) env[match[1]] = match[2].trim().replace(/^["']|["']$/g, '');
}
const database = new URL(env.DATABASE_URL);
if (database.pathname === '/sf_motos_intelligence_test') throw new Error('La configuración operativa no puede apuntar a la BD de prueba.');
database.pathname = '/sf_motos_intelligence_test';
const artifacts = join(process.env.LOCALAPPDATA ? join(process.env.LOCALAPPDATA, 'Temp', 'opencode') : tmpdir(), 'sf-motos-acceso');
const email = process.env.TEST_ADMIN_EMAIL || 'test-admin@sfmotos.local';
const password = process.env.TEST_ADMIN_PASSWORD || 'TestAdminOnly123!';
const baseURL = 'http://localhost:3003';
const processes = [];
const pageErrors = [];
let browser, api, csrf, clientId, clientCode;

async function freePort(port) {
  await new Promise((done, fail) => {
    const server = createServer();
    server.once('error', () => fail(new Error(`Puerto de pruebas ${port} ocupado; no se tocará ese proceso.`)));
    server.listen(port, () => server.close(done));
  });
}
function start(args, cwd, processEnv) {
  const child = spawn(process.execPath, args, { cwd, env: { ...process.env, ...processEnv }, stdio: ['ignore', 'pipe', 'pipe'] });
  let logs = '';
  child.stdout.on('data', data => { logs += data; }); child.stderr.on('data', data => { logs += data; });
  processes.push(child);
  child.logs = () => logs;
  return child;
}
async function ready(child, url) {
  for (let i = 0; i < 120; i++) {
    if (child.exitCode !== null) throw new Error(`No inició el servicio de pruebas: ${child.logs()}`);
    try { if ((await fetch(url)).ok) return; } catch { /* servicio arrancando */ }
    await new Promise(done => setTimeout(done, 500));
  }
  throw new Error('El servicio de pruebas no respondió a tiempo.');
}
async function newPage(width = 390, height = 844) {
  const context = await browser.newContext({ viewport: { width, height }, isMobile: width < 768, hasTouch: width < 768, locale: 'es-AR', reducedMotion: 'reduce' });
  const page = await context.newPage();
  page.on('pageerror', error => pageErrors.push(error.message));
  return { page, context };
}
async function access(page, mode = 'admin') {
  await page.goto(`${baseURL}/acceso${mode === 'cliente' ? '?modo=cliente' : ''}`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(mode === 'admin' ? 'Acceso administrativo' : 'Consultar mi estado de cuenta');
}

test.before(async () => {
  await freePort(3002); await freePort(3003); await mkdir(artifacts, { recursive: true });
  const apiProcess = start([resolve(backend, 'dist/src/main.js')], backend, {
    ...env, DATABASE_URL: database.toString(), PORT: '3002', CORS_ORIGIN: baseURL,
    CLIENT_CODE_PEPPER: randomBytes(32).toString('hex'), RATE_LIMIT_NAMESPACE: `access-ui-${Date.now()}`,
  });
  await ready(apiProcess, 'http://localhost:3002/api/health');
  api = await request.newContext({ baseURL: 'http://localhost:3002/api/' });
  const login = await api.post('auth/login', { data: { email, password } });
  assert.equal(login.status(), 201, 'Preparar primero la base independiente con npm test desde backend.');
  csrf = (await login.json()).csrfToken;
  const fixture = await api.post('clients', { headers: { 'x-csrf-token': csrf }, data: {
    firstName: 'Prueba', lastName: 'Acceso visual', documentNumber: `9${String(Date.now()).slice(-8)}`,
    phone: '1123456789', address: 'Domicilio exclusivo de prueba',
  } });
  assert.equal(fixture.status(), 201);
  const data = await fixture.json(); clientId = data.client.id; clientCode = data.accessCode;
  const compiled = process.env.TEST_FRONTEND_DIST;
  const uiProcess = start([resolve(frontend, 'node_modules/next/dist/bin/next'), compiled ? 'start' : 'dev', '--port', '3003'], frontend, {
    NODE_ENV: compiled ? 'production' : 'development', NEXT_DIST_DIR: compiled || `.next-e2e/access-${process.pid}`, BACKEND_API_URL: 'http://localhost:3002',
  });
  await ready(uiProcess, `${baseURL}/acceso`);
  browser = await chromium.launch({ headless: true });
}, { timeout: 180000 });

for (const width of [320, 390, 768, 1440]) {
  test(`Diseño ${width}px: ambos accesos legibles, sin desbordes y con controles táctiles`, async () => {
    const { page, context } = await newPage(width, width >= 768 ? 1000 : 844);
    try {
      await access(page);
      await expect(page.getByRole('img', { name: 'Logo SF MOTOS' })).toBeVisible();
      for (const mode of ['admin', 'cliente']) {
        if (mode === 'cliente') await page.getByRole('button', { name: 'Soy cliente', exact: true }).click();
        await expect(page.locator('form:visible')).toHaveCount(1);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
        for (const input of await page.locator('form:visible input').all()) {
          const bounds = await input.boundingBox(); assert.ok(bounds.height >= 48 && bounds.x >= 0 && bounds.x + bounds.width <= width);
          assert.ok(await input.evaluate(node => parseFloat(getComputedStyle(node).fontSize) >= 16), 'Los campos evitan el zoom automático de iOS.');
        }
        const action = page.locator('form:visible button[type="submit"]');
        const bounds = await action.boundingBox(); assert.ok(bounds.height >= 48 && bounds.width >= 200);
        await page.screenshot({ path: join(artifacts, `${width}-${mode}.png`), fullPage: true });
      }
    } finally { await context.close(); }
  });
}

test('Mostrar/ocultar contraseña conserva el valor y no envía el formulario; navegación por teclado', async () => {
  const { page, context } = await newPage();
  try {
    await access(page);
    let loginRequests = 0;
    page.on('request', r => { if (r.method() === 'POST' && r.url().endsWith('/auth/login')) loginRequests++; });
    await page.getByLabel('Correo electrónico', { exact: true }).fill(email);
    const input = page.getByLabel('Contraseña', { exact: true }); await input.fill('Valor-de-prueba');
    const toggle = page.getByRole('button', { name: 'Mostrar contraseña', exact: true });
    await toggle.focus(); await page.keyboard.press('Space');
    await expect(input).toHaveAttribute('type', 'text'); await expect(input).toHaveValue('Valor-de-prueba');
    await page.getByRole('button', { name: 'Ocultar contraseña', exact: true }).click();
    await expect(input).toHaveAttribute('type', 'password');
    await page.getByRole('button', { name: 'Soy cliente', exact: true }).click();
    await page.getByRole('button', { name: 'Administración', exact: true }).click();
    await expect(input).toHaveValue('Valor-de-prueba'); assert.equal(loginRequests, 0);
  } finally { await context.close(); }
});

test('Errores existentes accesibles y sanitización del código de 12 dígitos', async () => {
  const { page, context } = await newPage(320, 640);
  try {
    await access(page);
    await page.getByRole('button', { name: 'Iniciar sesión', exact: true }).click();
    await expect(page.locator('form:visible').getByRole('alert')).toContainText('Ingresá tu correo y contraseña');
    await page.getByRole('button', { name: 'Soy cliente', exact: true }).click();
    const input = page.getByLabel('Código privado de cliente', { exact: true });
    await input.fill('12abc345'); await expect(input).toHaveValue('12345');
    await page.getByRole('button', { name: 'Consultar estado de cuenta', exact: true }).click();
    await expect(page.locator('form:visible').getByRole('alert')).toContainText('12 dígitos');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await input.fill('000000000000');
    await page.getByRole('button', { name: 'Consultar estado de cuenta', exact: true }).click();
    await expect(page.locator('form:visible').getByRole('alert')).toContainText('El código ingresado no es válido.');
    await page.screenshot({ path: join(artifacts, '320-error.png'), fullPage: true });
  } finally { await context.close(); }
});

test('Autenticación administrativa real: ingreso y recuperación de sesión sin cambios', async () => {
  const { page, context } = await newPage();
  try {
    await access(page);
    await page.getByLabel('Correo electrónico', { exact: true }).fill(email);
    await page.getByLabel('Contraseña', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Iniciar sesión', exact: true }).click();
    await page.waitForURL('**/dashboard');
    const session = (await context.cookies()).find(c => c.name === 'sfm_admin_session');
    assert.equal(session.httpOnly, true);
    assert.equal((await page.request.get(`${baseURL}/api/auth/me`)).status(), 200);
    await page.goto(`${baseURL}/acceso`); await page.waitForURL('**/dashboard');
  } finally { await context.close(); }
});

test('Autenticación de cliente real: enlace directo, código privado y sesión del portal', async () => {
  const { page, context } = await newPage(320, 740);
  try {
    await access(page, 'cliente');
    await expect(page.getByRole('button', { name: 'Soy cliente', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await page.getByLabel('Código privado de cliente', { exact: true }).fill(clientCode);
    await page.getByRole('button', { name: 'Consultar estado de cuenta', exact: true }).click();
    await page.waitForURL('**/portal/estado-cuenta');
    const session = (await context.cookies()).find(c => c.name === 'sfm_client_session');
    assert.equal(session.httpOnly, true);
    const me = await page.request.get(`${baseURL}/api/client-auth/me`); assert.equal(me.status(), 200);
    const identity = (await me.json()).client;
    assert.equal(identity.id, undefined); // Etapa 9 intentionally removes internal client identifiers.
    assert.ok(identity.firstName);
    await page.goto(`${baseURL}/acceso?modo=cliente`); await page.waitForURL('**/portal/estado-cuenta');
    assert.deepEqual(pageErrors, []);
  } finally { await context.close(); }
});

test.after(async () => {
  if (browser) await browser.close();
  if (clientId && api) await api.post(`clients/${clientId}/archive`, { headers: { 'x-csrf-token': csrf } });
  if (api) await api.dispose();
  for (const child of processes.reverse()) {
    if (child.exitCode !== null) continue;
    if (process.platform === 'win32') await new Promise(done => { spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' }).once('exit', done); });
    else child.kill('SIGTERM');
  }
});
