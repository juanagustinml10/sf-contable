/** Pure presentation functions: no database, network or browser mocks. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
require('ts-node').register({ transpileOnly: true, skipProject: true, compilerOptions: { module: 'CommonJS', moduleResolution: 'Node', esModuleInterop: true } });
const { periodDates } = require('../../frontend/src/lib/dashboard-period.ts');
const { accountAmount, displayTotal } = require('../../frontend/src/lib/operational-overview.ts');

test('Períodos: día, semana desde lunes, mes, año y mes anterior cruzando de año', () => {
  const now = new Date('2026-01-02T12:00:00Z');
  assert.deepEqual(periodDates('today', now), { from: '2026-01-02', to: '2026-01-02' });
  assert.deepEqual(periodDates('week', now), { from: '2025-12-29', to: '2026-01-02' });
  assert.deepEqual(periodDates('month', now), { from: '2026-01-01', to: '2026-01-02' });
  assert.deepEqual(periodDates('year', now), { from: '2026-01-01', to: '2026-01-02' });
  assert.deepEqual(periodDates('previous', now), { from: '2025-12-01', to: '2025-12-31' });
  assert.deepEqual(periodDates('previous', new Date('2024-03-10T12:00:00Z')), { from: '2024-02-01', to: '2024-02-29' });
});
test('Cuentas: falta de acceso/datos no equivale a sin configurar ni a saldo cero', () => {
  assert.equal(accountAmount(null, 'ARS'), 'Información no disponible');
  assert.equal(accountAmount({ items: [], totals: {} }, 'ARS'), 'Sin cuentas configuradas');
  const data = { items: [{ type: 'CASH', currency: 'ARS', isActive: true }], totals: { ARS: { cash: 0, available: 0 } } };
  assert.match(accountAmount(data, 'ARS'), /0/); assert.match(accountAmount(data, 'ARS', 'cash'), /0/);
  assert.equal(accountAmount(data, 'USD'), 'Sin cuentas configuradas'); assert.equal(accountAmount(data, 'ARS', 'bank'), 'Sin cuentas configuradas');
  data.items[0].isActive = false; assert.equal(accountAmount(data, 'ARS'), 'Sin cuentas configuradas');
});
test('Sumas de presentación: centavos conservados y monedas nunca mezcladas', () => {
  const rows = [{ currency: 'ARS', balance: 0.1 }, { currency: 'ARS', balance: 0.2 }, { currency: 'USD', balance: 10.23 }];
  assert.equal(displayTotal(rows, 'ARS', 'balance'), 0.3); assert.equal(displayTotal(rows, 'USD', 'balance'), 10.23);
});
