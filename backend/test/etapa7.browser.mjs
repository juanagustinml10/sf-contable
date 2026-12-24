/** Real Chromium workflows against the isolated PostgreSQL/API harness. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';

if (new URL(process.env.DATABASE_URL || 'postgresql://localhost/unsafe').pathname !== '/sf_motos_intelligence_test') throw new Error('Solo base de pruebas.');
const frontend = fileURLToPath(new URL('../../frontend/', import.meta.url));
const { chromium, expect } = createRequire(resolve(frontend, 'package.json'))('@playwright/test');
let server, browser, page, client, supplier, cash, motorcycle, cashSale, financedSale;
let logs = '', authenticated = false; const errors = [], failures = [];
const today = () => new Date().toISOString().slice(0, 10);
const suffix = Date.now();

async function api(path, body) {
  const csrf = (await page.context().cookies()).find(c => c.name === 'sfm_csrf')?.value;
  const r = await page.request.post(`http://localhost:3003/api${path}`, { data: body, headers: { 'x-csrf-token': csrf } });
  assert.equal(r.status(), 201, await r.text()); return r.json();
}
async function data(path) { const r = await page.request.get(`http://localhost:3003/api${path}`); assert.equal(r.status(), 200, await r.text()); return r.json(); }
async function nav(path, title) { await page.goto(`http://localhost:3003/${path}`); await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible(); }
const dialog = () => page.getByRole('dialog');
async function option(value) { await dialog().locator(`select:has(option[value="${value}"])`).selectOption(value); }
async function field(text, value) { await dialog().getByText(text, { exact: true }).locator('..').locator('input').fill(value); }

test.before(async () => {
  server = spawn(process.execPath, [resolve(frontend, 'node_modules/next/dist/bin/next'), 'dev', '--port', '3003'], { cwd: frontend, env: { ...process.env, NEXT_DIST_DIR: '.next-e2e', BACKEND_API_URL: process.env.TEST_API_BASE.replace(/\/api$/, '') }, stdio: ['ignore', 'pipe', 'pipe'] });
  server.stdout.on('data', c => { logs += c; }); server.stderr.on('data', c => { logs += c; });
  let ready = false;
  for (let i = 0; i < 120; i++) { if (server.exitCode !== null) throw new Error(logs); try { if ((await fetch('http://localhost:3003/acceso')).ok) { ready = true; break; } } catch {} await new Promise(r => setTimeout(r, 500)); }
  assert.ok(ready, logs);
  browser = await chromium.launch({ headless: true }); page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true });
  page.on('pageerror', e => errors.push(e.message)); page.on('response', r => {
    const path = new URL(r.url()).pathname;
    const expectedAnonymousProbe = r.status() === 401 && (path === '/api/client-auth/me' || (!authenticated && path === '/api/auth/me'));
    if (path.startsWith('/api/') && r.status() >= 400 && !expectedAnonymousProbe) failures.push(`${r.status()} ${r.url()}`);
  });
  page.on('dialog', d => d.accept('Prueba auditada de navegador'));
  await page.goto('http://localhost:3003/acceso');
  await page.getByLabel('Correo electrónico').fill(process.env.TEST_ADMIN_EMAIL); await page.getByLabel('Contraseña', { exact: true }).fill(process.env.TEST_ADMIN_PASSWORD);
  await page.getByRole('button', { name: 'Iniciar sesión', exact: true }).click(); await page.waitForURL('**/dashboard');
  authenticated = true;
  client = (await api('/clients', { firstName: 'Browser', lastName: `E7-${suffix}`, documentNumber: `96${String(suffix).slice(-7)}`, phone: '1123456789', address: 'Calle de pruebas 123' })).client;
  supplier = await api('/suppliers', { name: `Proveedor navegador E7 ${suffix}`, phone: '1123456789' });
  cash = await api('/finance/accounts', { name: `Caja E7 navegador ${suffix}`, type: 'CASH', currency: 'ARS', openingBalance: '5000', openingDate: today(), idempotencyKey: randomUUID() });
  motorcycle = await api('/motorcycles', { brand: 'Honda', model: `Navegador E7 ${suffix}`, purchasePrice: '600', salePrice: '1000', currency: 'ARS', entryDate: today(), idempotencyKey: randomUUID() });
}, { timeout: 180000 });

test('Etapa 7 móvil: venta en un formulario confirma cuenta, cobro y saldo', async () => {
  await nav('ventas', 'Ventas'); await page.getByRole('button', { name: 'Nueva venta', exact: true }).click();
  await option(client.id); await option(motorcycle.id); await field('Importe abonado', '1000');
  await dialog().getByLabel('Cuenta financiera', { exact: true }).selectOption(cash.id);
  await dialog().getByRole('button', { name: 'Confirmar venta', exact: true }).click();
  await expect(dialog().getByText('Información de la operación, cuotas y pagos registrados.')).toBeVisible();
  const list = await data(`/sales?clientId=${client.id}`); cashSale = list.items[0]; assert.equal(cashSale.totalCollected, 1000); assert.equal(cashSale.balance, 0);
  assert.equal((await data('/finance/accounts')).items.find(a => a.id === cash.id).currentBalance, 6000);
}, { timeout: 90000 });

test('Etapa 7 móvil: compra parcial descuenta pago y genera deuda en el mismo formulario', async () => {
  await nav('motos', 'Motos'); await page.getByRole('button', { name: 'Ingresar moto', exact: true }).click();
  await dialog().getByLabel('Marca *', { exact: true }).fill('Yamaha'); await dialog().getByLabel('Modelo *', { exact: true }).fill(`Compra móvil E7 ${suffix}`);
  await dialog().getByLabel('Precio de venta de referencia *').fill('1200'); await dialog().getByLabel('Proveedor o agencia (opcional)').selectOption(supplier.id);
  await dialog().getByLabel('Modalidad de adquisición').selectOption('PARTIAL'); await dialog().getByLabel('Importe efectivamente abonado').fill('200');
  await dialog().getByLabel('Cuenta financiera', { exact: true }).selectOption(cash.id);
  await dialog().getByRole('button', { name: /Datos opcionales y fotografía/ }).click();
  await dialog().getByLabel('Precio de compra (dejar vacío si se desconoce)').fill('700');
  await dialog().getByRole('button', { name: 'Ingresar moto', exact: true }).click();
  await expect(dialog()).toHaveCount(0);
  assert.equal((await data('/finance/accounts')).items.find(a => a.id === cash.id).currentBalance, 5800);
  const detail = await data(`/suppliers/${supplier.id}`); assert.equal(detail.totalsByCurrency[0].pendingDebt, 500);
}, { timeout: 90000 });

test('Etapa 7 móvil: cobranza parcial de cuota con selección de cuenta', async () => {
  const m = await api('/motorcycles', { brand: 'Honda', model: `Cuotas móvil E7 ${suffix}`, salePrice: '1000', currency: 'ARS', entryDate: today(), idempotencyKey: randomUUID() });
  financedSale = await api('/sales', { clientId: client.id, motorcycleId: m.id, type: 'FINANCED', finalPrice: '1000', currency: 'ARS', saleDate: today(), installments: [{ number: 1, dueDate: today(), amount: '1000' }], idempotencyKey: randomUUID() });
  await nav('cuotas-cobranzas', 'Cuotas y cobranzas');
  await page.getByPlaceholder('Cliente, DNI, moto o VTA-...').fill(financedSale.sale.saleNumber); await page.getByRole('button', { name: 'Buscar', exact: true }).click();
  await page.getByRole('button', { name: 'Cobrar', exact: true }).click();
  await field('Importe', '100'); await dialog().getByLabel('Cuenta financiera', { exact: true }).selectOption(cash.id);
  await dialog().getByRole('button', { name: 'Registrar cobro', exact: true }).click(); await expect(dialog()).toHaveCount(0);
  const updated = await data(`/sales/${financedSale.sale.id}`); assert.equal(updated.installments[0].paidAmount, 100); assert.equal(updated.totals.balance, 900);
}, { timeout: 90000 });

test('Etapa 7: escritorio y móviles, conciliación, ficha de proveedor y costos sin desbordes', async () => {
  for (const width of [360, 390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const [route, title] of [['ventas', 'Ventas'], ['cuotas-cobranzas', 'Cuotas y cobranzas'], ['conciliacion', 'Conciliación administrativa']]) {
      await nav(route, title); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${route} ${width}`);
    }
  }
  await page.goto(`http://localhost:3003/proveedores/${supplier.id}`); await expect(page.getByText('Resumen de compras y pagos', { exact: true })).toBeVisible();
  await page.goto(`http://localhost:3003/motos/${motorcycle.id}`); await page.getByRole('button', { name: 'Asociar costo directo', exact: true }).click();
  await dialog().getByLabel('Concepto', { exact: true }).fill('Reparación documentada navegador'); await dialog().getByLabel('Importe', { exact: true }).fill('50');
  await dialog().getByLabel('Tratamiento financiero del costo').selectOption('COST_ONLY'); await dialog().getByRole('button', { name: 'Confirmar costo', exact: true }).click(); await expect(dialog()).toHaveCount(0);
  assert.equal((await data(`/sales/${cashSale.id}`)).pricing.grossProfit, 350);
  assert.deepEqual(errors, []); assert.deepEqual(failures, []);
}, { timeout: 180000 });

test.after(async () => { if (browser) await browser.close(); if (server && server.exitCode === null) await new Promise(done => spawn('taskkill', ['/pid', String(server.pid), '/T', '/F']).once('exit', done)); });
