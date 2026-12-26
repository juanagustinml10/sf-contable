/** Real browser flows against the SAME isolated test API as the integration suites. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const frontend = fileURLToPath(new URL('../../frontend/', import.meta.url));
const require = createRequire(resolve(frontend, 'package.json'));
const { chromium, expect } = require('@playwright/test');
if (new URL(process.env.DATABASE_URL || 'postgresql://localhost/unsafe').pathname !== '/sf_motos_intelligence_test') throw new Error('Usar TEST_BROWSER=1 npm test con BD aislada.');
let server, browser, page;
const errors = [];
let logs = '';
const suffix = Date.now();
const cash = `Caja móvil ${suffix}`;
const bank = `Banco móvil ${suffix}`;
const wallet = `Cartera móvil ${suffix}`;
const apiFailures = [];

test.before(async () => {
  server = spawn(process.execPath, [resolve(frontend, 'node_modules/next/dist/bin/next'), 'dev', '--port', '3003'], {
    cwd: frontend,
    env: { ...process.env, NEXT_DIST_DIR: '.next-e2e', BACKEND_API_URL: process.env.TEST_API_BASE.replace(/\/api$/, '') },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  server.stdout.on('data', c => { logs += c; }); server.stderr.on('data', c => { logs += c; });
  for (let i = 0; i < 120; i++) {
    if (server.exitCode !== null) throw new Error(logs);
    try { if ((await fetch('http://localhost:3003/acceso')).ok) break; } catch {}
    await new Promise(r => setTimeout(r, 500));
  }
  browser = await chromium.launch({ headless: true });
  page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, deviceScaleFactor: 1 });
  page.on('pageerror', error => errors.push(error.message));
  page.on('response', response => { if (response.url().includes('/api/finance') && response.status() >= 400) apiFailures.push(`${response.status()} ${response.url()}`); });
  page.on('dialog', dialog => dialog.accept());
  await page.goto('http://localhost:3003/acceso');
  await page.getByLabel('Correo electrónico').fill(process.env.TEST_ADMIN_EMAIL);
  await page.getByLabel('Contraseña', { exact: true }).fill(process.env.TEST_ADMIN_PASSWORD);
  await page.getByRole('button', { name: 'Iniciar sesión', exact: true }).click();
  await page.waitForURL('**/dashboard');
}, { timeout: 180000 });

async function navigate(route, title) {
  await page.goto(`http://localhost:3003/${route}`);
  await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible();
  await expect(page.getByText('Cargando información financiera…')).toHaveCount(0);
}
async function reveal(field) { if (!await field.isVisible()) await field.evaluate(el => { let ancestor = el.parentElement; while (ancestor) { if (ancestor.tagName === 'DETAILS') ancestor.open = true; ancestor = ancestor.parentElement; } }); }
async function fill(label, value) { const field = page.getByRole('dialog').getByLabel(label, { exact: true }); await reveal(field); await field.fill(value); }
async function select(label, value) { const field = page.getByRole('dialog').getByLabel(label, { exact: true }); await reveal(field); await field.selectOption(value); }
async function confirm() {
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Confirmar', exact: true }).click();
  await expect(dialog).toHaveCount(0, { timeout: 20000 });
}
function card(name) { return page.locator('div.rounded-xl').filter({ has: page.getByRole('heading', { name, exact: true }) }).last(); }

test('Navegador móvil: crear cuentas ARS, banco y cartera con saldos visibles', async () => {
  await navigate('caja-bancos', 'Caja y bancos');
  for (const [name, type, amount] of [[cash, 'CASH', '300'], [bank, 'BANK', '100'], [wallet, 'CHECK_WALLET', '0']]) {
    await page.getByRole('button', { name: 'Nueva cuenta', exact: true }).click();
    await fill('Nombre', name); await select('Tipo de cuenta', type); await fill('Saldo inicial', amount);
    if (type === 'BANK') await fill('Banco (opcional)', 'Banco de prueba');
    await confirm(); await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
  }
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'Sin desborde horizontal en 390px');
}, { timeout: 90000 });

test('Navegador móvil: ingreso, egreso, búsqueda e historial', async () => {
  await navigate('ingresos-egresos', 'Ingresos y gastos');
  for (const [direction, amount, concept] of [['INCOME', '50.25', `Ingreso móvil ${suffix}`], ['EXPENSE', '10.10', `Egreso móvil ${suffix}`]]) {
    await page.getByRole('button', { name: direction === 'INCOME' ? 'Registrar ingreso' : 'Registrar gasto', exact: true }).click();
    await fill('Concepto', concept);
    await page.getByRole('dialog').getByLabel('Cuenta financiera', { exact: true }).selectOption({ label: `${cash} (ARS)` });
    await fill('Importe', amount); await confirm();
    await expect(page.getByText(concept, { exact: true })).toBeVisible();
  }
  await reveal(page.getByLabel('Buscar', { exact: true }));
  await expect(page.getByLabel('Buscar', { exact: true })).toBeVisible();
  await page.getByLabel('Buscar', { exact: true }).fill(`Ingreso móvil ${suffix}`);
  await expect(page.getByText(`Egreso móvil ${suffix}`, { exact: true })).toHaveCount(0);
}, { timeout: 90000 });

test('Navegador móvil: transferencia, deuda y pago parcial', async () => {
  await navigate('caja-bancos', 'Caja y bancos');
  await page.getByRole('button', { name: 'Transferir', exact: true }).click();
  await page.getByRole('dialog').getByLabel('Cuenta de origen').selectOption({ label: `${cash} (ARS)` });
  await page.getByRole('dialog').getByLabel('Cuenta de destino').selectOption({ label: `${bank} (ARS)` });
  await fill('Importe', '20'); await confirm();
  await navigate('cuentas-por-pagar', 'Deudas de la agencia');
  await page.getByRole('button', { name: 'Nueva deuda', exact: true }).click();
  await fill('Acreedor / proveedor / persona', `Proveedor móvil ${suffix}`); await fill('Concepto', `Deuda móvil ${suffix}`); await fill('Importe total', '30'); await confirm();
  const debt = page.locator('div.rounded-xl').filter({ has: page.getByRole('heading', { name: `Proveedor móvil ${suffix}`, exact: true }) }).last();
  await debt.getByRole('button', { name: 'Registrar pago' }).click();
  await page.getByRole('dialog').getByLabel('Cuenta utilizada').selectOption({ label: `${bank} (ARS)` });
  await fill('Importe', '10'); await confirm();
  await expect(debt.getByText('Parcialmente pagada', { exact: true })).toBeVisible();
}, { timeout: 90000 });

test('Navegador móvil: cheque recibido, depósito y acreditación', async () => {
  await navigate('cheques', 'Cheques');
  await page.getByRole('button', { name: 'Nuevo cheque', exact: true }).click();
  await fill('Número de cheque', `MOV-${suffix}`); await fill('Banco', 'Banco prueba'); await fill('Emisor (opcional)', 'Cliente de prueba'); await fill('Importe', '25');
  await page.getByRole('dialog').getByLabel('Cartera / banco emisor').selectOption({ label: `${wallet} (ARS)` });
  await confirm();
  const check = card(`Cheque MOV-${suffix}`);
  await check.getByRole('button', { name: 'Depositar', exact: true }).click(); await confirm();
  await expect(check.getByText('Pendiente de acreditación', { exact: true })).toBeVisible();
  await check.getByRole('button', { name: 'Acreditar', exact: true }).click();
  await page.getByRole('dialog').getByLabel('Banco de acreditación').selectOption({ label: `${bank} (ARS)` }); await confirm();
  await expect(check.getByText('Acreditado / debitado', { exact: true })).toBeVisible();
}, { timeout: 90000 });

test('Navegador móvil: apertura y cierre de caja con diferencia no ajustada', async () => {
  await navigate('caja-bancos', 'Caja y bancos');
  await card(cash).getByRole('button', { name: 'Abrir arqueo', exact: true }).click(); await confirm();
  await navigate('arqueos', 'Arqueos');
  const audit = page.locator('div.rounded-2xl').filter({ hasText: `${cash} (ARS)` }).filter({ has: page.getByRole('button', { name: 'Confirmar cierre', exact: true }) }).last();
  await audit.getByRole('button', { name: 'Confirmar cierre', exact: true }).click(); await fill('Dinero contado', '319.15'); await fill('Observaciones (opcional)', 'Faltante físico controlado'); await confirm();
  await page.locator('div.rounded-2xl').filter({ has: page.getByText(`${cash} (ARS)`, { exact: true }) }).last().getByText('Información adicional', { exact: true }).click();
  await expect(page.getByText('Faltante físico controlado', { exact: true })).toBeVisible();
  await navigate('caja-bancos', 'Caja y bancos');
  await expect(card(cash).getByText(/320,15/).first()).toBeVisible();
}, { timeout: 90000 });

test('Escritorio y móvil 360px: módulos sin errores JS ni desbordes', async () => {
  for (const width of [360, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const [route, title] of [['caja-bancos', 'Caja y bancos'], ['ingresos-egresos', 'Ingresos y gastos'], ['cuentas-por-pagar', 'Deudas de la agencia'], ['cheques', 'Cheques']]) {
      await navigate(route, title);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${route}: sin desborde en ${width}px`);
    }
  }
  assert.deepEqual(errors, []); assert.deepEqual(apiFailures, []);
}, { timeout: 120000 });

test.after(async () => {
  if (browser) await browser.close();
  if (server && server.exitCode === null) {
    if (process.platform === 'win32') await new Promise(done => { spawn('taskkill', ['/pid', String(server.pid), '/T', '/F']).once('exit', done); });
    else server.kill('SIGTERM');
  }
});
