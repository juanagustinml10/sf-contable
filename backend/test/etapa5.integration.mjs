import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

const BASE = process.env.TEST_API_BASE || 'http://localhost:3001/api';
const prisma = new PrismaClient();
if (new URL(process.env.DATABASE_URL || 'postgresql://localhost/unsafe').pathname !== '/sf_motos_intelligence_test') throw new Error('Esta suite requiere la base independiente de pruebas. Ejecutá npm test.');
function localEnv(key) {
  if (process.env[key]) return process.env[key];
  try { const envPath = resolve(dirname(fileURLToPath(import.meta.url)), '../.env'); const line = readFileSync(envPath,'utf8').split(/\r?\n/).find((l)=>l.trim().startsWith(`${key}=`)); return line ? line.slice(line.indexOf('=')+1).trim().replace(/^["']|["']$/g,'') : ''; } catch { return ''; }
}
const ADMIN_EMAIL = process.env.TEST_ADMIN_EMAIL || localEnv('BOOTSTRAP_ADMIN_EMAIL');
const ADMIN_PASSWORD = process.env.TEST_ADMIN_PASSWORD || localEnv('BOOTSTRAP_ADMIN_PASSWORD');
let adminCookie=''; let adminCsrf='';
let cashAccount, bankAccount, walletAccount;
const created = { clients:[], motos:[], sales:[], payments:[] };
function parseCookies(res){ const raw=res.headers.getSetCookie?res.headers.getSetCookie():[]; const map={}; for(const line of raw){ const [kv]=line.split(';'); const idx=kv.indexOf('='); if(idx!==-1) map[kv.slice(0,idx).trim()]=kv.slice(idx+1).trim(); } return map; }
function cookieHeader(c){ return Object.entries(c).map(([k,v])=>`${k}=${v}`).join('; '); }
async function req(path,{method='GET',body,cookie='',csrf=''}={}){ if (path === '/sales' && body) for (const key of ['cashPayment', 'downPaymentPayment']) if (body[key]) body[key].accountId = body[key].method === 'CHECK' ? walletAccount : body[key].method === 'CASH' ? cashAccount : bankAccount; if (path.endsWith('/confirm-collection')) body.accountId = bankAccount; const headers={}; if(body!==undefined) headers['Content-Type']='application/json'; if(cookie) headers.Cookie=cookie; if(csrf) headers['x-csrf-token']=csrf; const res=await fetch(`${BASE}${path}`,{method,headers,body:body!==undefined?JSON.stringify(body):undefined}); let data=null; try{data=await res.json();}catch{data=null;} return {status:res.status,data,cookies:parseCookies(res)}; }
async function login(email,password){ const r=await req('/auth/login',{method:'POST',body:{email,password}}); assert.equal(r.status,201, JSON.stringify(r.data)); return {cookie:cookieHeader(r.cookies),csrf:r.cookies.sfm_csrf||r.data?.csrfToken||''}; }
const today = () => new Date().toISOString().slice(0,10);
const money = (v)=>Number(Number(v).toFixed(2));

test('0. prerequisitos', async () => {
  const h = await req('/health'); assert.equal(h.status,200);
  const a = await login(ADMIN_EMAIL, ADMIN_PASSWORD); adminCookie=a.cookie; adminCsrf=a.csrf;
  for (const [type, name] of [['CASH', 'Contado'], ['BANK', 'Banco'], ['CHECK_WALLET', 'Cartera']]) {
    const r = await req('/finance/accounts', { method: 'POST', cookie: adminCookie, csrf: adminCsrf, body: { name: `Regresión ventas ${name}`, type, currency: 'ARS', openingBalance: '0', openingDate: today() } });
    assert.equal(r.status, 201, JSON.stringify(r.data));
    if (type === 'CASH') cashAccount = r.data.id;
    if (type === 'BANK') bankAccount = r.data.id;
    if (type === 'CHECK_WALLET') walletAccount = r.data.id;
  }
});

test('1. regresión contado: venta y pago confirmados con un ingreso financiero', async () => {
  const suffix = Date.now();
  const client = await req('/clients', { method:'POST', cookie:adminCookie, csrf:adminCsrf, body:{ firstName:'Venta', lastName:'Contado', documentNumber:`8${String(suffix).slice(-8)}`, phone:'1123456789', address:'Calle de pruebas 123' } });
  assert.equal(client.status, 201, JSON.stringify(client.data));
  created.clients.push(client.data.client.id);
  const moto = await prisma.motorcycle.create({ data:{ internalCode:`MOTO-CASH-${suffix}`, brand:'Honda', model:'Wave', year:2024, plate:`C${String(suffix).slice(-6)}`, condition:'USED', status:'AVAILABLE', purchasePrice:1000, salePrice:1500, currency:'ARS' } });
  created.motos.push(moto.id);
  const sale = await req('/sales', { method:'POST', cookie:adminCookie, csrf:adminCsrf, body:{ clientId: client.data.client.id, motorcycleId: moto.id, type:'CASH', finalPrice:'1500.00', currency:'ARS', saleDate: today(), cashPayment:{ amount:'1500.00', currency:'ARS', method:'CASH', paidAt: today() }, idempotencyKey:`sale-cash-${suffix}` } });
  assert.equal(sale.status, 201, JSON.stringify(sale.data));
  created.sales.push(sale.data.sale.id);
  assert.equal(sale.data.sale.status,'CONFIRMED');
  assert.equal(money(sale.data.totals.balance), 0);
  assert.equal(sale.data.payments.length, 1);
  assert.equal(sale.data.payments[0].status,'CONFIRMED');
  const fm = await prisma.financialMovement.count({ where: { paymentId: sale.data.payments[0].id } });
  assert.equal(fm, 1);
});

test('2. venta financiada crea cuotas y anticipo pendiente por cheque', async () => {
  const suffix = Date.now()+1;
  const client = await req('/clients', { method:'POST', cookie:adminCookie, csrf:adminCsrf, body:{ firstName:'Venta', lastName:'Financiada', documentNumber:`7${String(suffix).slice(-8)}`, phone:'1123456789', address:'Calle de pruebas 123' } });
  assert.equal(client.status, 201);
  created.clients.push(client.data.client.id);
  const moto = await prisma.motorcycle.create({ data:{ internalCode:`MOTO-FIN-${suffix}`, brand:'Yamaha', model:'FZ', year:2023, plate:`F${String(suffix).slice(-6)}`, condition:'USED', status:'AVAILABLE', purchasePrice:2000, salePrice:3000, currency:'ARS' } });
  created.motos.push(moto.id);
  const sale = await req('/sales', { method:'POST', cookie:adminCookie, csrf:adminCsrf, body:{ clientId: client.data.client.id, motorcycleId: moto.id, type:'FINANCED', finalPrice:'3000.00', downPayment:'1000.00', currency:'ARS', saleDate: today(), installments:[{number:1,dueDate:today(),amount:'1000.00'},{number:2,dueDate:today(),amount:'1000.00'}], downPaymentPayment:{ amount:'1000.00', currency:'ARS', method:'CHECK', paidAt: today(), checkNumber:`CHK-${suffix}`, checkBank:'Banco', checkDueDate: today(), checkPhotoData:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR4nGMAAQAABQABDQottAAAAABJRU5ErkJggg==' }, idempotencyKey:`sale-fin-${suffix}` } });
  assert.equal(sale.status, 201, JSON.stringify(sale.data));
  created.sales.push(sale.data.sale.id);
  assert.equal(sale.data.installments.length, 2);
  assert.equal(sale.data.payments[0].status,'PENDING_COLLECTION');
  assert.equal(sale.data.payments[0].check.status,'PENDING');
  const fm = await prisma.financialMovement.count({ where: { paymentId: sale.data.payments[0].id } });
  assert.equal(fm, 1); // Custodia no disponible, no cobro.
});

test('3. confirmar cheque actualiza pago y traslada cartera a banco', async () => {
  const suffix = Date.now()+2;
  const client = await req('/clients', { method:'POST', cookie:adminCookie, csrf:adminCsrf, body:{ firstName:'Cobro', lastName:'Cheque', documentNumber:`6${String(suffix).slice(-8)}`, phone:'1123456789', address:'Calle de pruebas 123' } });
  created.clients.push(client.data.client.id);
  const moto = await prisma.motorcycle.create({ data:{ internalCode:`MOTO-CHK-${suffix}`, brand:'Corven', model:'Energy', year:2022, plate:`K${String(suffix).slice(-6)}`, condition:'USED', status:'AVAILABLE', purchasePrice:500, salePrice:1000, currency:'ARS' } });
  created.motos.push(moto.id);
  const sale = await req('/sales', { method:'POST', cookie:adminCookie, csrf:adminCsrf, body:{ clientId: client.data.client.id, motorcycleId: moto.id, type:'CASH', finalPrice:'1000.00', currency:'ARS', saleDate: today(), cashPayment:{ amount:'1000.00', currency:'ARS', method:'CHECK', paidAt: today(), checkNumber:`CHK2-${suffix}`, checkBank:'Banco', checkDueDate: today(), checkPhotoData:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR4nGMAAQAABQABDQottAAAAABJRU5ErkJggg==' }, idempotencyKey:`sale-chk-${suffix}` } });
  assert.equal(sale.status, 201, JSON.stringify(sale.data));
  created.sales.push(sale.data.sale.id);
  const paymentId = sale.data.payments[0].id;
  const confirm = await req(`/sales/payments/${paymentId}/confirm-collection`, { method:'POST', cookie:adminCookie, csrf:adminCsrf, body:{ collectedAt: today() } });
  assert.equal(confirm.status, 200, JSON.stringify(confirm.data));
  const detail = await req(`/sales/${sale.data.sale.id}`, { cookie:adminCookie });
  assert.equal(detail.data.payments[0].status,'CONFIRMED');
  assert.equal(detail.data.payments[0].check.status,'CLEARED');
  const fm = await prisma.financialMovement.count({ where: { paymentId } });
  assert.equal(fm, 3); // Custodia + salida de cartera + ingreso bancario.
});

test('4. anular pago revierte imputación y no permite anular venta con pagos activos', async () => {
  const suffix = Date.now()+3;
  const client = await req('/clients', { method:'POST', cookie:adminCookie, csrf:adminCsrf, body:{ firstName:'Void', lastName:'Pago', documentNumber:`5${String(suffix).slice(-8)}`, phone:'1123456789', address:'Calle de pruebas 123' } });
  created.clients.push(client.data.client.id);
  const moto = await prisma.motorcycle.create({ data:{ internalCode:`MOTO-VOID-${suffix}`, brand:'Gilera', model:'Smash', year:2021, plate:`V${String(suffix).slice(-6)}`, condition:'USED', status:'AVAILABLE', purchasePrice:300, salePrice:800, currency:'ARS' } });
  created.motos.push(moto.id);
  const sale = await req('/sales', { method:'POST', cookie:adminCookie, csrf:adminCsrf, body:{ clientId: client.data.client.id, motorcycleId: moto.id, type:'CASH', finalPrice:'800.00', currency:'ARS', saleDate: today(), cashPayment:{ amount:'800.00', currency:'ARS', method:'CASH', paidAt: today() }, idempotencyKey:`sale-void-${suffix}` } });
  assert.equal(sale.status, 201);
  created.sales.push(sale.data.sale.id);
  const paymentId = sale.data.payments[0].id;
  // cannot cancel sale with active payment
  const cancelBad = await req(`/sales/${sale.data.sale.id}/cancel`, { method:'POST', cookie:adminCookie, csrf:adminCsrf, body:{ reason:'test' } });
  assert.equal(cancelBad.status, 400);
  // void payment then cancel
  const voided = await req(`/sales/payments/${paymentId}/void`, { method:'POST', cookie:adminCookie, csrf:adminCsrf, body:{ reason:'error de carga' } });
  assert.equal(voided.status, 200, JSON.stringify(voided.data));
  const afterVoid = await req(`/sales/${sale.data.sale.id}`, { cookie:adminCookie });
  assert.equal(afterVoid.data.payments[0].status,'VOIDED');
  assert.equal(money(afterVoid.data.totals.balance), 800);
  const cancelOk = await req(`/sales/${sale.data.sale.id}/cancel`, { method:'POST', cookie:adminCookie, csrf:adminCsrf, body:{ reason:'anulada' } });
  assert.equal(cancelOk.status, 200, JSON.stringify(cancelOk.data));
  assert.equal(cancelOk.data.sale.status,'CANCELLED');
});

test.after(async () => {
  // Preserve fixtures for the Etapa-6 regression snapshot; only the harness resets this DB.
  await prisma.$disconnect();
});
