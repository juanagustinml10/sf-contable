/** Etapa 9: portal del cliente en Chromium móvil, sin datos operativos. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { mkdtemp } from 'node:fs/promises';
import { PrismaClient } from '@prisma/client';
import { startBrowserFrontend } from './browser-frontend.mjs';

if (new URL(process.env.DATABASE_URL || 'postgresql://localhost/unsafe').pathname !== '/sf_motos_intelligence_test') throw new Error('Usar npm run test:browser con base aislada.');
const prisma = new PrismaClient();
const frontend = fileURLToPath(new URL('../../frontend/', import.meta.url));
const { chromium, expect } = createRequire(resolve(frontend, 'package.json'))('@playwright/test');
const origin = 'http://localhost:3003';
const image = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR4nGMAAQAABQABDQottAAAAABJRU5ErkJggg==';
const day = (offset = 0) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
let server, browser, adminPage, roomA, cashA, wallet, saleA, codeA, codeB, screenshots, errors = [], logs = '';

test.before(async () => {
  screenshots = await mkdtemp(resolve(process.env.LOCALAPPDATA, 'Temp', 'opencode', 'sf-motos-portal-'));
  console.log(`Capturas de portal: ${screenshots}`);
  server = startBrowserFrontend(frontend);
  server.stdout.on('data', c => { logs += c; }); server.stderr.on('data', c => { logs += c; });
  let ready = false;
  for (let i = 0; i < 120; i++) { if (server.exitCode !== null) throw new Error(logs); try { if ((await fetch(`${origin}/acceso`)).ok) { ready = true; break; } } catch {} await new Promise(r => setTimeout(r, 500)); }
  assert.ok(ready, logs);
  browser = await chromium.launch({ headless: true });
  const admin = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  adminPage = await admin.newPage();
  adminPage.on('pageerror', e => errors.push(e.message));
  await adminPage.goto(`${origin}/acceso`);
  await adminPage.getByLabel('Correo electrónico').fill(process.env.TEST_ADMIN_EMAIL);
  await adminPage.getByLabel('Contraseña', { exact: true }).fill(process.env.TEST_ADMIN_PASSWORD);
  await adminPage.getByRole('button', { name: 'Iniciar sesión', exact: true }).click();
  await adminPage.waitForURL('**/dashboard');
  const csrf = async () => (await adminPage.context().cookies()).find(c => c.name === 'sfm_csrf')?.value;
  const send = async (method, path, data) => {
    const response = await adminPage.request[method](`${origin}/api${path}`, { data, headers: { 'x-csrf-token': await csrf() } });
    assert.ok(response.ok(), `${method} ${path} ${response.status()} ${await response.text()}`);
    return response.json();
  };
  const account = (name, type, currency) => send('post', '/finance/accounts', { name: `E9 navegador ${name}`, type, currency, openingBalance: '0', openingDate: day(), idempotencyKey: randomUUID() });
  cashA = await account('Efectivo ARS', 'CASH', 'ARS');
  wallet = await account('Cartera ARS', 'CHECK_WALLET', 'ARS');
  await send('put', '/portal-settings', { whatsappNumber: '5491123456789' });
  const person = async firstName => send('post', '/clients', { firstName, lastName: 'De navegador', documentNumber: `9${randomUUID().replace(/\D/g, '').slice(0, 8)}`, phone: '1123456789', address: 'Pruebas aisladas' });
  const a = await person('Ana');
  const b = await person('Beto');
  codeA = a.accessCode; codeB = b.accessCode;
  const moto = await send('post', '/motorcycles', { brand: 'Honda', model: `E9 ${randomUUID()}`, salePrice: '1000', purchasePrice: '600', currency: 'ARS', entryDate: day(), photoData: image, idempotencyKey: randomUUID() });
  saleA = await send('post', '/sales', { clientId: a.client.id, motorcycleId: moto.id, currency: 'ARS', finalPrice: '1000', saleDate: day(), type: 'FINANCED', downPayment: '200', downPaymentPayment: { amount: '200', currency: 'ARS', method: 'CASH', accountId: cashA.id, paidAt: day() }, installments: [{ number: 1, amount: '400', dueDate: day() }, { number: 2, amount: '400', dueDate: day(30) }], idempotencyKey: randomUUID() });
  // Vencimiento vencido como fixture histórico directo: la API valida contra la apertura financiera.
  await prisma.saleInstallment.update({ where: { id: saleA.installments[0].id }, data: { dueDate: new Date(`${day(-2)}T12:00:00Z`) } });
  await send('post', `/sales/${saleA.sale.id}/payments`, { amount: '100', currency: 'ARS', method: 'CASH', accountId: cashA.id, paidAt: day(), installmentId: saleA.installments[0].id, idempotencyKey: randomUUID() });
}, { timeout: 180000 });

async function clientSession(code, width = 390) {
  const context = await browser.newContext({ viewport: { width, height: 844 }, isMobile: width < 768, hasTouch: width < 768 });
  const page = await context.newPage();
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(`${origin}/acceso?modo=cliente`);
  await page.getByLabel('Código privado de cliente', { exact: true }).fill(code);
  await page.getByRole('button', { name: 'Consultar estado de cuenta', exact: true }).click();
  await page.waitForURL('**/portal/estado-cuenta');
  return { context, page };
}
const fits = async page => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'Desborde horizontal en el portal');
const balanceCard = page => page.locator('article').filter({ hasText: 'Saldo pendiente' }).first();

test('Etapa 9 móvil: resumen, moto con foto, progreso, cuotas y recibo real', async () => {
  roomA = await clientSession(codeA);
  const page = roomA.page;
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Ana');
  const nav = page.getByRole('navigation', { name: 'Secciones de mi cuenta' });
  await expect(nav.getByRole('button')).toHaveText(['Resumen', 'Mis motos', 'Cuotas', 'Pagos']);
  await expect(balanceCard(page)).toContainText('700');
  await expect(balanceCard(page)).toContainText('Total abonado');
  await expect(balanceCard(page)).toContainText('1 cuota vencida');
  await expect(page.getByRole('img', { name: /Honda/ }).first()).toBeVisible();
  await expect(page.getByRole('progressbar').first()).toHaveAttribute('aria-valuenow', '12.5');
  await nav.getByRole('button', { name: 'Mis motos', exact: true }).click();
  await expect(page.getByText('Anticipo abonado', { exact: true })).toBeVisible();
  await expect(page.getByText('Importe financiado', { exact: true })).toBeVisible();
  await expect(page.getByText('Cuotas pagadas', { exact: true })).toBeVisible();
  await nav.getByRole('button', { name: 'Cuotas', exact: true }).click();
  await expect(page.getByText('Cuota 1', { exact: true })).toBeVisible();
  await expect(page.getByText('Parcialmente pagada · Vencida')).toBeVisible();
  await expect(page.getByText('Recargos registrados', { exact: true }).first()).toBeVisible();
  await nav.getByRole('button', { name: 'Pagos', exact: true }).click();
  await expect(page.getByText('Anticipo', { exact: true }).first()).toBeVisible();
  const href = await page.getByRole('link', { name: 'Ver recibo', exact: true }).first().getAttribute('href');
  const receipt = await page.request.get(`${origin}${href}`);
  assert.equal(receipt.status(), 200);
  assert.match(await receipt.text(), /Recibo interno/);
  assert.match(receipt.headers()['content-security-policy'] || '', /default-src 'none'/);
  await expect(page.getByRole('link', { name: 'Contactar con SF MOTOS', exact: true })).toHaveAttribute('href', 'https://wa.me/5491123456789');
  await fits(page);
  assert.deepEqual(errors, []);
}, { timeout: 120000 });

async function adminCashPayment(amount) {
  const csrf = (await adminPage.context().cookies()).find(c => c.name === 'sfm_csrf')?.value;
  const response = await adminPage.request.post(`${origin}/api/sales/${saleA.sale.id}/payments`, { data: { amount: String(amount), currency: 'ARS', method: 'CASH', accountId: cashA.id, paidAt: day(), installmentId: saleA.installments[0].id, idempotencyKey: randomUUID() }, headers: { 'x-csrf-token': csrf } });
  assert.ok(response.ok(), `${response.status()} ${await response.text()}`);
}

test('Etapa 9: el cobro de la agencia actualiza el portal', async () => {
  const page = roomA.page;
  await adminCashPayment(100);
  await page.getByRole('button', { name: 'Resumen', exact: true }).click();
  // No recarga ni clic de actualizar: debe llegar por el intervalo automático.
  await expect(balanceCard(page)).toContainText('600', { timeout: 30000 });
  await expect(balanceCard(page)).toContainText('400');
  assert.deepEqual(errors, []);
}, { timeout: 60000 });

test('Etapa 9: cheque pendiente diferenciado y estado vacío en 320 px', async () => {
  const csrf = (await adminPage.context().cookies()).find(c => c.name === 'sfm_csrf')?.value;
  const response = await adminPage.request.post(`${origin}/api/sales/${saleA.sale.id}/payments`, { data: { amount: '200', currency: 'ARS', method: 'CHECK', accountId: wallet.id, paidAt: day(), installmentId: saleA.installments[0].id, checkNumber: `E9-${randomUUID()}`, checkBank: 'Banco de pruebas E9', checkDueDate: day(), checkPhotoData: image, idempotencyKey: randomUUID() }, headers: { 'x-csrf-token': csrf } });
  assert.ok(response.ok(), `${response.status()} ${await response.text()}`);
  const page = roomA.page;
  await page.getByLabel('Actualizar estado de cuenta').click();
  await page.getByRole('button', { name: 'Pagos', exact: true }).click();
  const pending = page.locator('article').filter({ hasText: 'Pendiente de acreditación' }).first();
  await expect(pending).toContainText('Cheque pendiente de acreditación');
  await expect(pending.getByRole('link', { name: 'Ver recibo', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Resumen', exact: true }).click();
  await expect(balanceCard(page)).toContainText('600');
  const empty = await clientSession(codeB, 320);
  await expect(empty.page.getByText('Todavía no tenés operaciones registradas')).toBeVisible();
  await expect(empty.page.getByRole('navigation', { name: 'Secciones de mi cuenta' })).toHaveCount(0);
  await expect(empty.page.getByRole('link', { name: 'Contactar con SF MOTOS', exact: true })).toBeVisible();
  await fits(empty.page);
  await empty.context.close();
  assert.deepEqual(errors, []);
}, { timeout: 90000 });

test('Etapa 9: cuatro vistas con datos reales en 320, 390, 768 y 1440 px, y descarga de recibo', async () => {
  const page = roomA.page;
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const name of ['Resumen', 'Mis motos', 'Cuotas', 'Pagos']) {
      await page.getByRole('navigation', { name: 'Secciones de mi cuenta' }).getByRole('button', { name, exact: true }).click();
      await fits(page);
      await page.screenshot({ path: resolve(screenshots, `${width}-${name.replaceAll(' ', '-')}.png`), fullPage: true });
    }
  }
  const download = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Descargar recibo', exact: true }).first().click();
  const file = await download;
  assert.match(file.suggestedFilename(), /^recibo-.*\.html$/);
  assert.equal(await file.failure(), null);
  assert.deepEqual(errors, []);
}, { timeout: 120000 });

test('Etapa 9: aislamiento entre clientes y separación total del panel administrativo', async () => {
  const summary = await (await roomA.page.request.get(`${origin}/api/client-auth/summary`)).json();
  const photo = summary.sections.operations[0].motorcycle.photoUrl;
  const receipt = summary.sections.payments.find(p => p.receiptUrl).receiptUrl;
  const intruder = await clientSession(codeB);
  assert.equal((await intruder.page.request.get(`${origin}${photo}`)).status(), 404);
  assert.equal((await intruder.page.request.get(`${origin}${receipt}`)).status(), 404);
  const page = intruder.page;
  const chrome = await page.evaluate(() => ({ adminShell: !!document.querySelector('.admin-shell'), sidebar: !!document.querySelector('nav[aria-label="Navegación principal"]'), mobile: !!document.querySelector('nav[aria-label="Navegación móvil"]') }));
  assert.deepEqual(chrome, { adminShell: false, sidebar: false, mobile: false });
  assert.equal(await page.locator('a[href^="/motos"], a[href^="/ventas"], a[href^="/caja-bancos"], a[href^="/usuarios"]').count(), 0);
  assert.equal((await page.request.get(`${origin}/api/clients`)).status(), 401);
  await intruder.context.close();
  await roomA.context.close();
  assert.deepEqual(errors, []);
}, { timeout: 90000 });

test.after(async () => { await prisma.$disconnect(); if (browser) await browser.close(); if (server && server.exitCode === null) await new Promise(done => spawn('taskkill', ['/pid', String(server.pid), '/T', '/F']).once('exit', done)); });
