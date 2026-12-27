/** Full administrative UI regression. Never runs against the operational database. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { mkdtemp } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { startBrowserFrontend } from './browser-frontend.mjs';

if (new URL(process.env.DATABASE_URL || 'postgresql://localhost/unsafe').pathname !== '/sf_motos_intelligence_test') throw new Error('Usar npm run test:browser con base aislada.');
const frontend = fileURLToPath(new URL('../../frontend/', import.meta.url));
const { chromium, expect } = createRequire(resolve(frontend, 'package.json'))('@playwright/test');
const prisma = new PrismaClient();
const origin = 'http://localhost:3003';
const today = () => new Date().toISOString().slice(0, 10);
let server, browser, page, client, clientCode, supplier, moto, cash, bank, screenshots;
let logs = '', authenticated = false;
const jsErrors = [], httpErrors = [], consoleErrors = [];

async function post(path, body) {
  const csrf = (await page.context().cookies()).find(c => c.name === 'sfm_csrf')?.value;
  const r = await page.request.post(`${origin}/api${path}`, { data: body, headers: { 'x-csrf-token': csrf } });
  assert.ok(r.ok(), `${path} ${r.status()} ${await r.text()}`); return r.json();
}
async function get(path) { const r = await page.request.get(`${origin}/api${path}`); assert.ok(r.ok(), await r.text()); return r.json(); }
async function login(target, email = process.env.TEST_ADMIN_EMAIL, password = process.env.TEST_ADMIN_PASSWORD) {
  await target.goto(`${origin}/acceso`); await target.getByLabel('Correo electrónico').fill(email); await target.getByLabel('Contraseña', { exact: true }).fill(password); await target.getByRole('button', { name: 'Iniciar sesión', exact: true }).click();
}
async function navigate(route) { await page.goto(`${origin}${route}`, { waitUntil: 'networkidle' }); await expect(page.locator('main h1')).toBeVisible(); }
async function fit(target, label) {
  const overflow = await target.evaluate(() => ({ width: innerWidth, document: document.documentElement.scrollWidth, offenders: [...document.querySelectorAll('main *')].filter(el => el.getBoundingClientRect().right > innerWidth + 2 && getComputedStyle(el).position !== 'absolute' && !el.closest('.overflow-x-auto')).slice(0, 8).map(el => `${el.tagName}.${el.className}`) }));
  assert.ok(overflow.document <= overflow.width + 1, `${label}: ${JSON.stringify(overflow)}`);
}

test.before(async () => {
  screenshots = await mkdtemp('C:\\Users\\Agustin\\AppData\\Local\\Temp\\opencode\\sf-motos-redesign-');
  console.log(`Capturas de revisión: ${screenshots}`);
  server = startBrowserFrontend(frontend);
  server.stdout.on('data', c => { logs += c; }); server.stderr.on('data', c => { logs += c; });
  let ready = false;
  for (let i = 0; i < 120; i++) { if (server.exitCode !== null) throw new Error(logs); try { if ((await fetch(`${origin}/acceso`)).ok) { ready = true; break; } } catch {} await new Promise(r => setTimeout(r, 500)); }
  assert.ok(ready, logs);
  browser = await chromium.launch({ headless: true }); page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true });
  page.on('pageerror', e => jsErrors.push(e.message));
  page.on('console', message => { if (message.type() === 'error' && !message.text().includes('401 (Unauthorized)')) consoleErrors.push(message.text()); });
  page.on('response', r => { const path = new URL(r.url()).pathname; const probe = r.status() === 401 && (path === '/api/client-auth/me' || (!authenticated && path === '/api/auth/me')); if (path.startsWith('/api/') && r.status() >= 400 && !probe) httpErrors.push(`${r.status()} ${path}`); });
  page.on('dialog', d => d.accept('Revisión de interfaz'));
  await login(page); await page.waitForURL('**/dashboard'); authenticated = true;
  const c = await post('/clients', { firstName: 'María', lastName: `Interfaz ${Date.now()}`, documentNumber: `93${String(Date.now()).slice(-7)}`, phone: '1123456789', address: 'Av. de la agencia 123' }); client = c.client; clientCode = c.accessCode;
  supplier = await post('/suppliers', { name: 'Proveedor de revisión de interfaz', phone: '1123456789' });
  cash = await post('/finance/accounts', { name: 'Caja de revisión visual', type: 'CASH', currency: 'ARS', openingBalance: '5000', openingDate: today(), idempotencyKey: randomUUID() });
  bank = await post('/finance/accounts', { name: 'Banco de revisión visual', type: 'BANK', currency: 'ARS', openingBalance: '2000', openingDate: today(), idempotencyKey: randomUUID() });
  moto = await post('/motorcycles', { brand: 'Honda', model: 'Wave revisión visual', salePrice: '1000', purchasePrice: '600', currency: 'ARS', entryDate: today(), supplierId: supplier.id, idempotencyKey: randomUUID() });
}, { timeout: 180000 });

test('Rediseño: siete secciones, barra inferior y permisos conservados', async () => {
  await page.setViewportSize({ width: 1440, height: 1000 }); await navigate('/dashboard');
  const nav = page.getByRole('navigation', { name: 'Navegación principal', exact: true });
  await expect(nav.getByRole('link')).toHaveText(['Inicio', 'Clientes', 'Motos', 'Ventas y cobranzas', 'Finanzas', 'Reportes', 'Configuración']);
  await page.setViewportSize({ width: 320, height: 780 });
  const bottom = page.getByRole('navigation', { name: 'Navegación móvil' }); await expect(bottom).toBeVisible(); await expect(bottom.getByRole('link')).toHaveText(['Inicio', 'Clientes', 'Motos', 'Ventas']);
  await bottom.getByRole('button', { name: 'Más secciones' }).click(); await expect(page.getByRole('dialog').getByRole('navigation', { name: 'Navegación principal' }).getByRole('link')).toHaveCount(7);
  await page.getByRole('dialog').getByRole('link', { name: 'Finanzas', exact: true }).click(); await expect(page.locator('main h1')).toHaveText('Caja y bancos');
  await expect(page.getByRole('navigation', { name: 'Opciones de Finanzas', exact: true }).getByRole('link', { name: 'Arqueos', exact: true })).toBeVisible();
  await fit(page, 'Menú 320');
});

test('Rediseño: Inicio tiene solo cuatro indicadores y no inventa ganancia neta', async () => {
  await navigate('/dashboard');
  const metrics = page.getByRole('region', { name: 'Resumen del mes' }); await expect(metrics.locator(':scope > div')).toHaveCount(4);
  await expect(metrics.getByText('Ingresos del mes', { exact: true })).toBeVisible(); await expect(metrics.getByText('Ganancia neta', { exact: true })).toBeVisible(); await expect(metrics.getByText('Pendiente de cobro', { exact: true })).toBeVisible(); await expect(metrics.getByText('Cuotas vencidas', { exact: true })).toBeVisible();
  await expect(metrics.getByText('No disponible', { exact: true })).toBeVisible(); await expect(page.getByText('Datos de demostración')).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Acciones frecuentes' }).getByRole('link')).toHaveCount(5);
});

test('Navegación contextual: iconos, identidad SF, ubicación, selección y scroll independiente en cuatro anchos', async () => {
  const routes = [
    ['/motos', 'Motos', 'Disponibles'], ['/motos?estado=SOLD', 'Motos', 'Vendidas'], ['/motos?estado=ALL', 'Motos', 'Todas las motos'],
    ['/ventas', 'Ventas y cobranzas', 'Ventas'], ['/cuotas-cobranzas?estado=OVERDUE', 'Ventas y cobranzas', 'Cuotas vencidas'],
    ['/caja-bancos', 'Finanzas', 'Caja y bancos'], ['/conciliacion', 'Finanzas', 'Revisar operaciones anteriores'],
    ['/reportes', 'Reportes', 'Resumen'], ['/usuarios', 'Configuración', 'Usuarios y permisos'],
  ];
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 960 });
    for (const [route, section, active] of routes) {
      await navigate(route);
      const nav = page.getByRole('navigation', { name: `Opciones de ${section}`, exact: true }); await expect(nav).toBeVisible();
      await expect(nav.locator('[aria-current="page"]')).toHaveCount(1);
      await expect(nav.getByRole('link', { name: active, exact: true })).toHaveAttribute('aria-current', 'page');
      assert.equal(await nav.locator('a svg').count(), await nav.getByRole('link').count(), 'Un icono por acceso');
      const headingBox = await page.locator('main h1').boundingBox(), navBox = await nav.boundingBox();
      assert.ok(navBox.y >= headingBox.y + headingBox.height, 'Navegación debajo del título');
      const colors = await nav.locator('[aria-current="page"]').evaluate(el => ({ bg: getComputedStyle(el).backgroundColor, text: getComputedStyle(el).color }));
      assert.equal(colors.bg, 'rgb(200, 30, 30)'); assert.equal(colors.text, 'rgb(255, 255, 255)');
      const strip = nav.locator('.module-tabs__scroll');
      const visible = await strip.evaluate(el => { const a = el.querySelector('[aria-current="page"]').getBoundingClientRect(), b = el.getBoundingClientRect(); return a.left >= b.left - 1 && a.right <= b.right + 1; });
      assert.ok(visible, 'Pestaña activa dentro de la franja, incluso al final de Finanzas');
      if (width === 320 && section === 'Finanzas') assert.ok(await strip.evaluate(el => el.scrollWidth > el.clientWidth), 'Scroll horizontal dentro del componente');
      await fit(page, `Pestañas ${route} ${width}`);
      if (['/motos', '/ventas', '/caja-bancos', '/reportes', '/usuarios'].includes(route)) await page.screenshot({ path: resolve(screenshots, `tabs-${width}-${section.replaceAll(' ', '-')}.png`), fullPage: true });
    }
  }
  await navigate('/motos'); await expect(page.getByText('Tus motos, una por una.', { exact: false })).toHaveCount(0);
  const nav = page.getByRole('navigation', { name: 'Opciones de Motos', exact: true });
  await nav.getByRole('link', { name: 'Vendidas', exact: true }).focus(); await expect(nav.getByRole('link', { name: 'Vendidas', exact: true })).toBeFocused();
  await page.keyboard.press('Enter'); await page.waitForURL('**/motos?estado=SOLD'); await expect(nav.getByRole('link', { name: 'Vendidas', exact: true })).toHaveAttribute('aria-current', 'page');
}, { timeout: 240000 });

test('Recuperación: indicadores y gráfico coinciden con la API real, período y monedas funcionales', async () => {
  await navigate('/dashboard');
  const summary = page.getByRole('region', { name: 'Resumen del mes' });
  for (const currency of ['ARS', 'USD']) {
    await page.getByLabel('Moneda del resumen', { exact: true }).selectOption(currency);
    const flow = await get('/finance/cash-flow');
    const money = value => new Intl.NumberFormat('es-AR', { style: 'currency', currency, minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(value);
    await expect(summary.locator(':scope > div').first()).toContainText(money(flow.period.income[currency]));
    const sales = []; for (let p = 1; ; p++) { const r = await get(`/sales?status=CONFIRMED&limit=50&page=${p}`); sales.push(...r.items); if (p >= r.totalPages) break; }
    const outstanding = sales.filter(s => s.currency === currency && s.balance > 0);
    await expect(summary.locator(':scope > div').nth(2)).toContainText(`${new Set(outstanding.map(s => s.clientId || s.client.id)).size} clientes con deuda`);
    const installments = []; for (let p = 1; ; p++) { const r = await get(`/installments?limit=50&page=${p}`); installments.push(...r.items); if (p >= r.totalPages) break; }
    const overdue = installments.filter(i => i.currency === currency && i.isOverdue && i.balance > 0 && i.status !== 'CANCELED');
    await expect(summary.locator(':scope > div').nth(3)).toContainText(`${overdue.length} cuotas`);
    await expect(summary.locator(':scope > div').nth(3)).toContainText(money(overdue.reduce((sum, i) => sum + i.balance, 0)));
    await expect(page.getByRole('img', { name: `Evolución real de ingresos y egresos en ${currency}, últimos seis meses` })).toBeVisible();
  }
  await page.getByLabel('Moneda del resumen', { exact: true }).selectOption('ARS');
  for (const [value, label] of [['today', 'Ingresos de hoy'], ['week', 'Ingresos de la semana'], ['previous', 'Ingresos del mes anterior'], ['year', 'Ingresos del año'], ['month', 'Ingresos del mes']]) {
    const response = page.waitForResponse(r => r.url().includes('/finance/cash-flow?') && r.status() === 200);
    await page.getByLabel('Período', { exact: true }).selectOption(value); await response;
    await expect(summary.getByText(label, { exact: true })).toBeVisible();
  }
  await page.getByLabel('Período', { exact: true }).selectOption('custom');
  await page.getByLabel('Desde', { exact: true }).fill('2019-10-01'); await page.getByLabel('Hasta', { exact: true }).fill('2019-10-31');
  await page.getByRole('button', { name: 'Aplicar período', exact: true }).click(); await expect(summary.locator(':scope > div').first()).toContainText('$ 0');
  await expect(summary.getByText('Sin base de comparación válida', { exact: true })).toBeVisible();
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 960 });
    for (const name of ['Ingresos y egresos', 'Dinero disponible', 'Próximas cuotas por cobrar', 'Próximos pagos de la agencia', 'Últimos cinco movimientos financieros', 'Motos e inventario']) await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
    await expect(page.locator('.recharts-surface').first()).toBeVisible(); assert.equal(await page.locator('.recharts-xAxis .recharts-cartesian-axis-tick').count(), 6, 'Seis meses renderizados incluso con saldo cero'); await fit(page, `Dashboard recuperado ${width}`);
  }
}, { timeout: 120000 });

test('Rediseño: registrar gasto desde Inicio, campos dinámicos y un solo descuento', async () => {
  await page.setViewportSize({ width: 390, height: 844 }); await navigate('/dashboard');
  const before = (await get('/finance/accounts')).items.find(a => a.id === bank.id).currentBalance;
  await page.getByRole('link', { name: 'Registrar gasto', exact: true }).click();
  const dialog = page.getByRole('dialog'); await expect(dialog.getByRole('heading', { name: 'Registrar gasto' })).toBeVisible();
  await expect(dialog.getByLabel('Referencia (opcional)', { exact: true })).toBeHidden();
  await dialog.getByLabel('Concepto', { exact: true }).fill('Limpieza del local - interfaz'); await dialog.getByLabel('Importe', { exact: true }).fill('25');
  await dialog.getByLabel('Medio de pago', { exact: true }).selectOption('Transferencia bancaria'); await expect(dialog.getByLabel('Referencia (opcional)', { exact: true })).toBeVisible();
  await dialog.getByLabel('Cuenta financiera', { exact: true }).selectOption(bank.id); await dialog.getByLabel('Referencia (opcional)', { exact: true }).fill('Comprobante de revisión');
  assert.ok(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth + 1), 'Formulario sin desborde');
  await dialog.getByRole('button', { name: 'Confirmar', exact: true }).click(); await expect(dialog).toHaveCount(0);
  assert.equal((await get('/finance/accounts')).items.find(a => a.id === bank.id).currentBalance, before - 25);
  assert.equal((await get('/finance/movements?q=Limpieza%20del%20local%20-%20interfaz')).total, 1);
});

test('Rediseño: cliente con datos indispensables, opcionales desplegables y acceso al portal', async () => {
  await navigate('/dashboard'); await page.getByRole('link', { name: 'Nuevo cliente', exact: true }).click();
  const dialog = page.getByRole('dialog'); await expect(dialog.getByRole('heading', { name: 'Nuevo cliente' })).toBeVisible();
  await expect(dialog.getByLabel('Correo electrónico (opcional)', { exact: true })).toBeHidden();
  await dialog.getByLabel('Nombre', { exact: true }).fill('Cliente'); await dialog.getByLabel('Apellido', { exact: true }).fill('Formulario simple'); await dialog.getByLabel('DNI', { exact: true }).fill(`92${String(Date.now()).slice(-7)}`); await dialog.getByLabel('Teléfono', { exact: true }).fill('1123456789'); await dialog.getByLabel('Dirección', { exact: true }).fill('Calle 123');
  await dialog.locator('summary').click(); await expect(dialog.getByLabel('Correo electrónico (opcional)', { exact: true })).toBeVisible(); await dialog.getByLabel('Correo electrónico (opcional)', { exact: true }).fill('cliente-interfaz@example.test');
  await dialog.getByRole('button', { name: 'Crear cliente', exact: true }).click(); await expect(dialog).toHaveCount(0);
  await expect(page.getByText('Código privado de Cliente Formulario simple', { exact: true })).toBeVisible();
  const actual = await get('/clients?q=Formulario%20simple'); assert.equal(actual.items.length, 1); assert.equal(actual.items[0].email, 'cliente-interfaz@example.test');
});

test('Rediseño: todas las pantallas y fichas en 320, 390, 768 y 1440 px', async () => {
  const routes = ['/dashboard', '/clientes', `/clientes/${client.id}`, '/motos?estado=AVAILABLE', '/motos?estado=SOLD', `/motos/${moto.id}`, '/proveedores', `/proveedores/${supplier.id}`, '/ventas', '/cuotas-cobranzas?estado=PENDING', '/cuotas-cobranzas?estado=OVERDUE', '/historial-pagos', '/caja-bancos', '/ingresos-egresos', '/cuentas-por-pagar', '/cheques', '/arqueos', '/conciliacion', '/cambio-monedas', '/reportes', '/prediccion-flujo-caja', '/configuracion', '/usuarios', '/asistente-ia', '/notificaciones'];
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 960 });
    for (let index = 0; index < routes.length; index++) {
      await navigate(routes[index]); await fit(page, `${routes[index]} @ ${width}`);
      if (['/dashboard', '/motos?estado=AVAILABLE', '/ventas', '/caja-bancos', '/reportes', '/configuracion'].includes(routes[index])) await page.screenshot({ path: resolve(screenshots, `${width}-${index}.png`), fullPage: true });
    }
  }
  assert.deepEqual(jsErrors, []); assert.deepEqual(httpErrors, []);
  assert.deepEqual(consoleErrors.filter(e => !e.includes('Failed to load resource')), []);
}, { timeout: 360000 });

test('Rediseño: todos los formularios esenciales caben en móvil', async () => {
  await page.setViewportSize({ width: 320, height: 780 });
  for (const [route, button] of [['/clientes', 'Nuevo cliente'], ['/motos', 'Ingresar moto'], ['/proveedores', 'Nuevo proveedor'], ['/ventas', 'Nueva venta'], ['/ingresos-egresos', 'Registrar gasto'], ['/caja-bancos', 'Nueva cuenta'], ['/cuentas-por-pagar', 'Nueva deuda'], ['/cheques', 'Nuevo cheque'], ['/usuarios', 'Nuevo usuario']]) {
    await navigate(route); await page.getByRole('button', { name: button, exact: true }).click();
    const d = page.getByRole('dialog'); await expect(d).toBeVisible(); assert.ok(await d.evaluate(el => el.scrollWidth <= el.clientWidth + 1), `${button}: sin desborde`);
    await d.getByRole('button', { name: 'Cerrar', exact: true }).click(); await expect(d).toHaveCount(0);
  }
}, { timeout: 120000 });

test('Rediseño: un usuario con acceso solo a cuentas no recibe datos ni acciones de otros módulos', async () => {
  const permission = await prisma.permission.findUniqueOrThrow({ where: { code: 'finance.accounts.read' } });
  const role = await prisma.role.create({ data: { code: `UI_${randomUUID()}`, name: 'Solo cuentas', isSystem: false, permissions: { create: { permissionId: permission.id } } } });
  const email = `ui-${randomUUID()}@test.local`; await prisma.user.create({ data: { name: 'Consulta de cuentas', email, roleId: role.id, passwordHash: await bcrypt.hash('UiReadOnlyOnly123!', 10) } });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } }); const restricted = await context.newPage(); const failures = [];
  restricted.on('response', r => { const path = new URL(r.url()).pathname; if (path.startsWith('/api/finance') && r.status() >= 400) failures.push(r.status()); });
  await login(restricted, email, 'UiReadOnlyOnly123!'); await restricted.waitForURL('**/caja-bancos');
  await expect(restricted.getByRole('navigation', { name: 'Navegación principal' }).getByRole('link')).toHaveText(['Finanzas']);
  await expect(restricted.getByRole('button', { name: 'Nueva cuenta', exact: true })).toHaveCount(0); await expect(restricted.getByRole('button', { name: 'Transferir', exact: true })).toHaveCount(0);
  assert.deepEqual(failures, []); await context.close();
});

test('Recuperación: lectura de movimientos no exige permisos de cuentas/deudas y no filtra sus datos', async () => {
  const permissions = await prisma.permission.findMany({ where: { code: { in: ['dashboard.read', 'finance.movements.read'] } } });
  const role = await prisma.role.create({ data: { code: `FLOWUI_${randomUUID()}`, name: 'Solo flujo', permissions: { create: permissions.map(p => ({ permissionId: p.id })) } } });
  const email = `flowui-${randomUUID()}@test.local`; await prisma.user.create({ data: { name: 'Flujo sin cuentas', email, roleId: role.id, passwordHash: await bcrypt.hash('FlowReadOnly123!', 10) } });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } }); const target = await context.newPage(), requested = [];
  target.on('request', r => { if (new URL(r.url()).pathname.startsWith('/api/')) requested.push(new URL(r.url()).pathname); });
  await login(target, email, 'FlowReadOnly123!'); await target.waitForURL('**/dashboard');
  await expect(target.getByRole('img', { name: 'Evolución real de ingresos y egresos en ARS, últimos seis meses' })).toBeVisible();
  await expect(target.getByRole('region', { name: 'Acciones frecuentes' }).getByRole('link')).toHaveCount(0);
  const accounts = target.locator('section').filter({ has: target.getByRole('heading', { name: 'Dinero disponible', exact: true }) }); await expect(accounts).toContainText('Información no disponible');
  for (const path of ['/api/finance/accounts', '/api/finance/payables', '/api/finance/summary', '/api/sales', '/api/installments', '/api/motorcycles']) assert.equal(requested.includes(path), false, `${path} no autorizado no debe solicitarse`);
  await fit(target, 'Flujo con permisos mínimos 390'); await context.close();
});

test('Recuperación: caja, fichas y formularios muestran los datos importantes sin desplegables', async () => {
  await page.setViewportSize({ width: 320, height: 960 }); await navigate('/caja-bancos');
  for (const label of ['Desde', 'Hasta']) await expect(page.getByLabel(label, { exact: true })).toBeVisible();
  for (const name of ['Ingresos y gastos del período', 'Próximos vencimientos', 'Últimos movimientos']) await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Registrar ingreso', exact: true })).toBeVisible(); await expect(page.getByRole('button', { name: 'Registrar gasto', exact: true })).toBeVisible();
  await navigate(`/clientes/${client.id}`); await expect(page.getByText(client.publicCode, { exact: true })).toBeVisible(); await expect(page.getByRole('heading', { name: 'Historial de compras y pagos', exact: true })).toBeVisible();
  await navigate(`/motos/${moto.id}`); await expect(page.getByText(moto.internalCode, { exact: true })).toBeVisible();
  await navigate('/ventas'); await page.getByRole('button', { name: 'Nueva venta', exact: true }).click(); const d = page.getByRole('dialog');
  await expect(d.getByLabel('Fecha de venta', { exact: true })).toBeVisible(); await expect(d.getByLabel('Fecha de pago', { exact: true })).toBeVisible();
  await d.getByLabel('Moto disponible', { exact: true }).selectOption(moto.id); await expect(d.getByText('Precio de referencia', { exact: true })).toBeVisible();
  await d.getByRole('button', { name: 'Cerrar', exact: true }).click();
  await navigate('/reportes'); for (const c of ['ARS', 'USD']) await expect(page.getByRole('img', { name: `Evolución real de ingresos y egresos en ${c}, últimos seis meses` })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Exportar PDF · Próximamente', exact: true })).toBeDisabled(); await fit(page, 'Reportes recuperados 320');
}, { timeout: 90000 });

test('Recuperación: faltante, sobrante y sin diferencias visibles sin modificar el saldo contable', async () => {
  const cases = [];
  for (const [counted, label] of [['90', 'Faltante'], ['110', 'Sobrante'], ['100', 'Sin diferencias']]) {
    const account = await post('/finance/accounts', { name: `Arqueo ${label} ${Date.now()}`, type: 'CASH', currency: 'ARS', openingBalance: '100', openingDate: today(), idempotencyKey: randomUUID() });
    const audit = await post('/finance/cash-audits/open', { accountId: account.id, idempotencyKey: randomUUID() });
    const closed = await post(`/finance/cash-audits/${audit.id}/close`, { countedBalance: counted, idempotencyKey: randomUUID() });
    assert.equal(Number(closed.expectedBalance), 100); assert.equal(Number(closed.difference), Number(counted) - 100);
    assert.equal((await get('/finance/accounts')).items.find(a => a.id === account.id).currentBalance, 100);
    cases.push({ account, label });
  }
  await navigate('/arqueos');
  for (const { account, label } of cases) {
    const card = page.locator('div.rounded-2xl').filter({ has: page.getByText(`${account.name} (ARS)`, { exact: true }) }).last();
    await expect(card.getByText(new RegExp(`^${label} ·`))).toBeVisible();
    for (const text of ['Saldo inicial', 'Ingresos', 'Egresos', 'Saldo esperado', 'Importe contado']) await expect(card.getByText(text, { exact: false }).first()).toBeVisible();
  }
  await fit(page, 'Arqueos recuperados');
});

test('Rediseño: portal del cliente conserva su acceso y estado de cuenta en las cuatro resoluciones', async () => {
  const context = await browser.newContext(); const portal = await context.newPage();
  const loginResponse = await context.request.post(`${origin}/api/client-auth/login`, { data: { code: clientCode } }); assert.equal(loginResponse.status(), 201);
  for (const width of [320, 390, 768, 1440]) { await portal.setViewportSize({ width, height: 900 }); await portal.goto(`${origin}/portal/estado-cuenta`); await expect(portal.locator('h1')).toBeVisible(); await fit(portal, `Portal ${width}`); }
  await context.close();
}, { timeout: 90000 });

test('Rediseño: venta, financiación y cobro de cuota operativos en las cuatro resoluciones', async () => {
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 960 });
    const financed = [390, 1440].includes(width);
    const unit = await post('/motorcycles', { brand: 'Yamaha', model: `Revisión de flujo ${width}`, salePrice: '1000', purchasePrice: '600', currency: 'ARS', entryDate: today(), idempotencyKey: randomUUID() });
    const before = (await get('/finance/accounts')).items.find(a => a.id === cash.id).currentBalance;
    await navigate('/dashboard'); await page.getByRole('link', { name: 'Nueva venta', exact: true }).click();
    let d = page.getByRole('dialog'); await d.getByLabel('Cliente', { exact: true }).selectOption(client.id); await d.getByLabel('Moto disponible', { exact: true }).selectOption(unit.id);
    if (financed) {
      await d.getByLabel('Modalidad', { exact: true }).selectOption('FINANCED');
      await d.getByText('Cantidad de cuotas', { exact: true }).locator('..').locator('input').fill('2');
      await d.getByText('Primer vencimiento', { exact: true }).locator('..').locator('input').fill(today());
      await d.getByRole('button', { name: 'Generar cuotas iguales', exact: true }).click();
    } else await d.getByLabel('Cuenta financiera', { exact: true }).selectOption(cash.id);
    assert.ok(await d.evaluate(el => el.scrollWidth <= el.clientWidth + 1), `Venta ${width}: sin desborde`);
    const response = page.waitForResponse(r => new URL(r.url()).pathname === '/api/sales' && r.request().method() === 'POST');
    await d.getByRole('button', { name: 'Confirmar venta', exact: true }).click();
    const res = await response; assert.equal(res.status(), 201, await res.text()); let sale = await res.json();
    assert.equal(sale.totals.totalCollected, financed ? 0 : 1000); assert.equal((await get('/finance/accounts')).items.find(a => a.id === cash.id).currentBalance, before + (financed ? 0 : 1000));
    if (!financed) {
      const another = await post('/motorcycles', { brand: 'Honda', model: `Cuota ${width}`, salePrice: '1000', currency: 'ARS', entryDate: today(), idempotencyKey: randomUUID() });
      sale = await post('/sales', { clientId: client.id, motorcycleId: another.id, type: 'FINANCED', finalPrice: '1000', currency: 'ARS', saleDate: today(), installments: [{ number: 1, dueDate: today(), amount: '1000' }], idempotencyKey: randomUUID() });
    }
    await navigate('/cuotas-cobranzas?estado=PENDING'); await page.getByPlaceholder('Cliente, DNI, moto o VTA-...').fill(sale.sale.saleNumber); await page.getByRole('button', { name: 'Buscar', exact: true }).click(); await page.getByRole('button', { name: 'Cobrar', exact: true }).first().click();
    d = page.getByRole('dialog'); await d.getByLabel('Importe', { exact: true }).fill('100'); await d.getByLabel('Cuenta financiera', { exact: true }).selectOption(cash.id);
    assert.ok(await d.evaluate(el => el.scrollWidth <= el.clientWidth + 1), `Cobranza ${width}: sin desborde`);
    await d.getByRole('button', { name: 'Confirmar cobro', exact: true }).click(); await expect(d).toHaveCount(0);
    const actual = await get(`/sales/${sale.sale.id}`); assert.equal(actual.installments[0].paidAmount, 100); assert.equal(actual.totals.balance, 900);
    assert.equal((await get('/finance/accounts')).items.find(a => a.id === cash.id).currentBalance, before + (financed ? 0 : 1000) + 100);
    await fit(page, `Flujo diario ${width}`);
  }
  assert.deepEqual(jsErrors, []); assert.deepEqual(httpErrors, []);
}, { timeout: 240000 });

test.after(async () => { await prisma.$disconnect(); if (browser) await browser.close(); if (server && server.exitCode === null) await new Promise(done => spawn('taskkill', ['/pid', String(server.pid), '/T', '/F']).once('exit', done)); });
