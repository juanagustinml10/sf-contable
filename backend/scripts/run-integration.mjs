/**
 * Harness de pruebas de integración aislado:
 * - Crea y limpia una base de datos exclusiva de pruebas (nunca toca la BD operativa).
 * - Levanta el backend compilado en un puerto propio con pepper y credenciales de prueba.
 * - Aísla el limitador por IP mediante RATE_LIMIT_NAMESPACE sin debilitar el límite real.
 * - Reinicia el backend entre suites para que cada una tenga ventanas limpias de limitación.
 */
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PrismaClient } from '@prisma/client';

const BACKEND = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const TEST_DB = 'sf_motos_intelligence_test';
const PORT = Number(process.env.TEST_API_PORT || 3002);
const API_BASE = `http://localhost:${PORT}/api`;
const TEST_ADMIN_EMAIL = 'test-admin@sfmotos.local';
const TEST_ADMIN_PASSWORD = 'TestAdminOnly123!';
const TEST_PEPPER = randomBytes(32).toString('hex');
const RUN_ID = `${Date.now()}-${randomBytes(4).toString('hex')}`;
const photoDirectory = await mkdtemp(resolve(tmpdir(), 'sf-motos-test-'));

function loadEnv(filePath) {
  const result = {};
  for (const line of readFileSync(filePath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const idx = trimmed.indexOf('=');
    if (idx === -1) continue;
    let value = trimmed.slice(idx + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    result[trimmed.slice(0, idx).trim()] = value;
  }
  return result;
}

const env = loadEnv(resolve(BACKEND, '.env'));
if (!env.DATABASE_URL) throw new Error('DATABASE_URL no configurada en backend/.env');
if (new URL(env.DATABASE_URL).pathname === `/${TEST_DB}`) throw new Error('La base operativa no puede ser la misma base que el harness va a recrear.');
if ([3000, 3001, 3003].includes(PORT)) throw new Error('TEST_API_PORT no puede ocupar un puerto operativo o del frontend de pruebas.');

const testUrl = new URL(env.DATABASE_URL);
testUrl.pathname = `/${TEST_DB}`;
const TEST_DATABASE_URL = testUrl.toString();
const maintenanceUrl = new URL(env.DATABASE_URL);
maintenanceUrl.pathname = '/postgres';

const baseEnv = {
  ...process.env,
  ...env,
  PORT: String(PORT),
  DATABASE_URL: TEST_DATABASE_URL,
  CLIENT_CODE_PEPPER: TEST_PEPPER,
  BOOTSTRAP_ADMIN_EMAIL: TEST_ADMIN_EMAIL,
  BOOTSTRAP_ADMIN_PASSWORD: TEST_ADMIN_PASSWORD,
  RATE_LIMIT_NAMESPACE: `test-${RUN_ID}`,
  MOTORCYCLE_PHOTO_DIR: photoDirectory,
  PAYMENT_PROOF_DIR: resolve(photoDirectory, 'payments'),
  FINANCIAL_PROOF_DIR: resolve(photoDirectory, 'finance'),
};

function runCommand(command, args) {
  return new Promise((done, fail) => {
    const winShell = process.platform === 'win32';
    const child = spawn(winShell ? `${command} ${args.join(' ')}` : command, winShell ? [] : args, {
      cwd: BACKEND,
      env: baseEnv,
      shell: winShell,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let output = '';
    child.stdout.on('data', (c) => { output += c; });
    child.stderr.on('data', (c) => { output += c; });
    child.on('exit', (code) => {
      if (code === 0) done(output);
      else fail(new Error(`${command} ${args.join(' ')} falló (código ${code}):\n${output}`));
    });
  });
}

function runTests(file, extraEnv) {
  return new Promise((done, fail) => {
    const child = spawn(process.execPath, ['--test', `test/${file}`], {
      cwd: BACKEND,
      env: { ...baseEnv, ...extraEnv },
      stdio: 'inherit',
    });
    child.on('exit', (code) => {
      if (code === 0) done();
      else fail(new Error(`Suite ${file} falló (código ${code})`));
    });
  });
}

function startBackend(namespace) {
  const child = spawn(process.execPath, [resolve(BACKEND, 'dist/src/main.js')], {
    cwd: BACKEND,
    env: { ...baseEnv, RATE_LIMIT_NAMESPACE: namespace },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let logs = '';
  child.stdout.on('data', (c) => { logs += c; });
  child.stderr.on('data', (c) => { logs += c; });
  child.logs = () => logs;
  return child;
}

async function waitForHealth(child) {
  for (let i = 0; i < 80; i++) {
    if (child.exitCode !== null) throw new Error(`Backend de pruebas terminó inesperadamente:\n${child.logs()}`);
    try {
      const res = await fetch(`${API_BASE}/health`);
      if (res.ok) return;
    } catch { /* aún arrancando */ }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Backend de pruebas no respondió /health:\n${child.logs()}`);
}

async function stopBackend(child) {
  if (!child || child.exitCode !== null) return;
  child.kill('SIGTERM');
  await new Promise((done) => {
    const timer = setTimeout(() => { child.kill('SIGKILL'); done(); }, 4000);
    child.once('exit', () => { clearTimeout(timer); done(); });
  });
}

async function prepareTestDatabase() {
  const adminPrisma = new PrismaClient({ datasources: { db: { url: maintenanceUrl.toString() } } });
  try {
    await adminPrisma.$executeRawUnsafe(
      `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${TEST_DB}' AND pid <> pg_backend_pid()`,
    );
    await adminPrisma.$executeRawUnsafe(`DROP DATABASE IF EXISTS "${TEST_DB}"`);
    await adminPrisma.$executeRawUnsafe(`CREATE DATABASE "${TEST_DB}"`);
  } finally {
    await adminPrisma.$disconnect();
  }
  await runCommand('npx', ['prisma', 'migrate', 'deploy']);
  await runCommand('npm', ['run', 'prisma:seed']);
}

async function runSuite(file, namespace) {
  console.log(`\n=== Ejecutando ${file} (namespace=${namespace}) ===`);
  const backend = startBackend(namespace);
  try {
    await waitForHealth(backend);
    await runTests(file, {
      TEST_API_BASE: API_BASE,
      TEST_ADMIN_EMAIL,
      TEST_ADMIN_PASSWORD,
    });
  } catch (e) {
    console.error(e.message);
    throw e;
  } finally {
    await stopBackend(backend);
  }
}

async function buildBrowserFrontend() {
  const frontend = resolve(BACKEND, '../frontend');
  baseEnv.TEST_FRONTEND_DIST = '.next-e2e/verified';
  console.log('\n=== Compilando frontend de navegador aislado (producción) ===');
  await new Promise((done, fail) => {
    const child = spawn(process.execPath, [resolve(frontend, 'node_modules/next/dist/bin/next'), 'build'], {
      cwd: frontend,
      env: { ...baseEnv, NODE_ENV: 'production', NEXT_DIST_DIR: baseEnv.TEST_FRONTEND_DIST, BACKEND_API_URL: API_BASE.replace(/\/api$/, '') },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let logs = '';
    child.stdout.on('data', c => { logs += c; }); child.stderr.on('data', c => { logs += c; });
    child.once('error', fail);
    child.once('exit', code => code === 0 ? done() : fail(new Error(`Build de navegador falló: ${logs}`)));
  });
}

try {
  await runTests('dashboard.presentation.mjs', {});
  await runCommand('npm', ['run', 'build']);
  await prepareTestDatabase();
  await runSuite('etapa2.integration.mjs', `etapa2-${RUN_ID}`);
  await runSuite('etapa3.integration.mjs', `etapa3-${RUN_ID}`);
  await runSuite('etapa4.integration.mjs', `etapa4-${RUN_ID}`);
  await runSuite('etapa5.integration.mjs', `etapa5-${RUN_ID}`);
  await runSuite('etapa6.integration.mjs', `etapa6-${RUN_ID}`);
  await runSuite('etapa7.integration.mjs', `etapa7-${RUN_ID}`);
  await runSuite('etapa8.integration.mjs', `etapa8-${RUN_ID}`);
  await runSuite('etapa9.integration.mjs', `etapa9-${RUN_ID}`);
  await runSuite('dashboard.integration.mjs', `dashboard-${RUN_ID}`);
  if (process.env.TEST_BROWSER === '1' || process.argv.includes('--browser')) {
    await buildBrowserFrontend();
    await runSuite('etapa6.browser.mjs', `browser-${RUN_ID}`);
    await runSuite('etapa7.browser.mjs', `browser7-${RUN_ID}`);
    await runSuite('redesign.browser.mjs', `redesign-${RUN_ID}`);
    await runSuite('etapa8.browser.mjs', `browser8-${RUN_ID}`);
    await runSuite('etapa9.browser.mjs', `browser9-${RUN_ID}`);
  }
  console.log('\nTodas las suites de integración pasaron contra la base de pruebas aislada.');
} catch (e) {
  console.error('\nFalló la ejecución de pruebas de integración.', e.message);
  process.exitCode = 1;
} finally {
  // Cerrar conexiones de la BD de pruebas antes de abandonar el proceso si hiciera falta.
  const cleanup = new PrismaClient({ datasources: { db: { url: TEST_DATABASE_URL } } });
  await cleanup.$disconnect().catch(() => {});
  await rm(photoDirectory, { recursive: true, force: true });
}
