import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';

if (new URL(process.env.DATABASE_URL || 'postgresql://localhost/unsafe').pathname !== '/sf_motos_intelligence_test') throw new Error('Usar npm run test:browser con base aislada.');
const frontend = fileURLToPath(new URL('../../frontend/', import.meta.url));
const { chromium, expect } = createRequire(resolve(frontend, 'package.json'))('@playwright/test');
const origin = 'http://localhost:3003';
const today = () => new Date().toISOString().slice(0, 10);
let server, browser, page, cash, usd, bank, wallet;
let logs = '';
const errors = [];
async function post(path, body) {
  const csrf = (await page.context().cookies()).find(c => c.name === 'sfm_csrf')?.value;
  const r = await page.request.post(`${origin}/api${path}`, { data: { idempotencyKey: randomUUID(), ...body }, headers: { 'x-csrf-token': csrf } });
  assert.ok(r.ok(), `${r.status()} ${await r.text()}`); return r.json();
}
async function get(path) { const r = await page.request.get(`${origin}/api${path}`); assert.ok(r.ok(), await r.text()); return r.json(); }
test.before(async () => {
  server = spawn(process.execPath, [resolve(frontend, 'node_modules/next/dist/bin/next'), 'dev', '--port', '3003'], { cwd: frontend, env: { ...process.env, NEXT_DIST_DIR: '.next-e2e', BACKEND_API_URL: process.env.TEST_API_BASE.replace(/\/api$/, '') }, stdio: ['ignore', 'pipe', 'pipe'] });
  server.stdout.on('data', c => { logs += c; }); server.stderr.on('data', c => { logs += c; });
  let ready = false;
  for (let i = 0; i < 120; i++) { if (server.exitCode !== null) throw new Error(logs); try { if ((await fetch(`${origin}/acceso`)).ok) { ready = true; break; } } catch {} await new Promise(r => setTimeout(r, 500)); }
  assert.ok(ready, logs);
  browser = await chromium.launch({ headless: true }); page = await browser.newPage();
  page.on('pageerror', e => errors.push(e.message)); page.on('dialog', d => d.accept());
  await page.goto(`${origin}/acceso`); await page.getByLabel('Correo electrónico').fill(process.env.TEST_ADMIN_EMAIL); await page.getByLabel('Contraseña', { exact: true }).fill(process.env.TEST_ADMIN_PASSWORD); await page.getByRole('button', { name: 'Iniciar sesión', exact: true }).click(); await page.waitForURL('**/dashboard');
  const account = (name, type, currency, openingBalance) => post('/finance/accounts', { name: `E8 navegador ${name}`, type, currency, openingBalance, openingDate: today() });
  cash = await account('Pesos', 'CASH', 'ARS', '100000'); usd = await account('Dólares', 'CASH', 'USD', '1000'); bank = await account('Banco USD', 'BANK', 'USD', '2000'); wallet = await account('Cartera USD', 'CHECK_WALLET', 'USD', '0');
}, { timeout: 180000 });

test('Etapa 8: vista previa, confirmación, historial y anulación responsive', async () => {
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 }); await page.goto(`${origin}/cambio-monedas`);
    await page.getByRole('button', { name: 'Nueva operación', exact: true }).click();
    let d = page.getByRole('dialog');
    await d.getByLabel('Desde qué cuenta', { exact: true }).selectOption(cash.id); await d.getByLabel('Cuánto entrega', { exact: true }).fill('1000');
    await d.getByLabel('En qué cuenta', { exact: true }).selectOption(usd.id); await d.getByLabel('Cuánto recibe', { exact: true }).fill('10');
    await d.getByRole('button', { name: 'Revisar saldos', exact: true }).click(); await expect(d.getByRole('region', { name: 'Vista previa' })).toBeVisible();
    await expect(d.getByText(/No determinada/).last()).toBeVisible();
    assert.ok(await d.evaluate(el => el.scrollWidth <= el.clientWidth + 1), `Formulario ${width}`);
    const before = (await get('/finance/accounts')).items.find(a => a.id === cash.id).currentBalance;
    await d.getByRole('button', { name: 'Confirmar operación', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Detalle de operación', exact: true })).toBeVisible();
    assert.equal((await get('/finance/accounts')).items.find(a => a.id === cash.id).currentBalance, before - 1000);
    d = page.getByRole('dialog'); await d.getByLabel('Motivo de anulación').fill(`Revisión navegador ${width}`); await d.getByRole('button', { name: 'Anular con reversiones', exact: true }).click();
    await expect(d.getByText(/Anulada por/)).toBeVisible(); assert.equal((await get('/finance/accounts')).items.find(a => a.id === cash.id).currentBalance, before);
    await d.getByRole('button', { name: 'Cerrar', exact: true }).click();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `Pantalla ${width}`);
  }
}, { timeout: 180000 });

test('Etapa 8: cheque pendiente, acreditación única y comisión separada', async () => {
  await page.goto(`${origin}/cambio-monedas`); await page.getByRole('button', { name: 'Nueva operación', exact: true }).click();
  let d = page.getByRole('dialog'); await d.getByLabel('Medio de liquidación', { exact: true }).selectOption('RECEIVED');
  await d.getByLabel('Desde qué cuenta', { exact: true }).selectOption(cash.id); await d.getByLabel('Cuánto entrega', { exact: true }).fill('1000'); await d.getByLabel('En qué cuenta', { exact: true }).selectOption(bank.id); await d.getByLabel('Cuánto recibe', { exact: true }).fill('10');
  const number = `BROWSER-${randomUUID()}`; await d.getByLabel('Número de cheque', { exact: true }).fill(number); await d.getByLabel('Cartera de cheques', { exact: true }).selectOption(wallet.id);
  await d.locator('summary').click(); await d.getByLabel('Comisión explícita (opcional)', { exact: true }).fill('5'); await d.getByLabel('Cuenta de la comisión', { exact: true }).selectOption(cash.id);
  await d.getByRole('button', { name: 'Revisar saldos', exact: true }).click(); await expect(d.getByRole('button', { name: 'Confirmar operación', exact: true })).toBeEnabled();
  const before = (await get('/finance/accounts')).items.find(a => a.id === cash.id).currentBalance;
  await d.getByRole('button', { name: 'Confirmar operación', exact: true }).click(); await expect(page.getByRole('heading', { name: 'Detalle de operación' })).toBeVisible();
  assert.equal((await get('/finance/accounts')).items.find(a => a.id === cash.id).currentBalance, before);
  const exchanges = await get('/finance/exchanges?settlementStatus=PENDING'); const exchange = exchanges.items.find(e => e.checks.some(c => c.number === number)); assert.ok(exchange);
  await post(`/finance/checks/${exchange.checks[0].id}/status`, { status: 'CLEARED', settlementAccountId: bank.id });
  await post(`/finance/checks/${exchange.checks[0].id}/status`, { status: 'CLEARED', settlementAccountId: bank.id });
  assert.equal((await get('/finance/accounts')).items.find(a => a.id === cash.id).currentBalance, before - 1000 + 5);
  const detail = await get(`/finance/exchanges/${exchange.id}`); assert.equal(detail.settlementStatus, 'COMPLETED'); assert.equal(detail.movements.filter(m => m.type === 'EXCHANGE_COMMISSION').length, 1);
  assert.deepEqual(errors, []);
}, { timeout: 90000 });

test('Etapa 8: sin cuentas, la pantalla pide configuración sin inventar datos', async () => {
  await page.route('**/api/finance/accounts', route => route.fulfill({ json: { items: [], totals: {} } }));
  await page.goto(`${origin}/cambio-monedas`); await expect(page.getByRole('heading', { name: 'Configuración previa necesaria' })).toBeVisible(); await expect(page.getByRole('button', { name: 'Nueva operación', exact: true })).toBeDisabled();
  await page.unroute('**/api/finance/accounts');
});
test.after(async () => { if (browser) await browser.close(); if (server && server.exitCode === null) await new Promise(done => spawn('taskkill', ['/pid', String(server.pid), '/T', '/F']).once('exit', done)); });
