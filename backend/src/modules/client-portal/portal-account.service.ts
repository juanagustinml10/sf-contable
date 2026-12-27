import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { createHmac } from 'crypto';
import { readFile } from 'fs/promises';
import path from 'path';
import { PrismaService } from '../../common/prisma/prisma.service';

const dec = (n: Prisma.Decimal | number | string) => new Prisma.Decimal(n);
const num = (n: Prisma.Decimal) => Number(n.toFixed(2));
const positive = (n: Prisma.Decimal) => Prisma.Decimal.max(n, 0);
const escapeHtml = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const methods: Record<string, string> = { CASH: 'Efectivo', BANK_TRANSFER: 'Transferencia', BANK_DEBIT: 'Débito bancario', CARD: 'Tarjeta', CHECK: 'Cheque acreditado', OTHER: 'Otro' };

/** Read-only projection. No account, check document, ledger or internal identifier is serialized. */
@Injectable()
export class PortalAccountService {
  constructor(private readonly prisma: PrismaService) {}

  private ref(kind: string, id: string) {
    return createHmac('sha256', process.env.CLIENT_CODE_PEPPER || 'dev-pepper-change-me').update(`portal-resource:${kind}:${id}`).digest('base64url');
  }

  async summary(clientId: string) {
    return this.prisma.$transaction(async tx => {
      const sales = await tx.sale.findMany({
        where: { clientId }, orderBy: [{ saleDate: 'desc' }, { createdAt: 'desc' }],
        select: {
          id: true, saleDate: true, finalPrice: true, downPayment: true, financedAmount: true, currency: true, status: true, type: true,
          motorcycle: { select: { brand: true, model: true, year: true, photoPath: true } },
          installments: { orderBy: { number: 'asc' }, select: { id: true, number: true, amount: true, surchargeAmount: true, totalAmount: true, paidAmount: true, dueDate: true, currency: true, status: true } },
          payments: { orderBy: [{ paidAt: 'desc' }, { createdAt: 'desc' }], select: {
            id: true, receiptNumber: true, paidAt: true, collectedAt: true, amount: true, currency: true, method: true, status: true, purpose: true, targetInstallmentId: true,
            check: { select: { status: true } }, allocations: { select: { amount: true, installment: { select: { number: true } } } },
          } },
        },
      });
      const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
      const installments: any[] = [], payments: any[] = [];
      const operations = sales.map(s => {
        const id = this.ref('sale', s.id), label = `${s.motorcycle.brand} ${s.motorcycle.model}`;
        const active = s.status === 'CONFIRMED';
        const collected = s.payments.filter(p => p.status === 'CONFIRMED').reduce((sum, p) => sum.plus(p.amount), dec(0));
        const allocated = s.payments.filter(p => p.status === 'CONFIRMED').reduce((sum, p) => p.allocations.reduce((n, a) => n.plus(a.amount), sum), dec(0));
        const liveInstallments = s.installments.filter(i => i.status !== 'CANCELED');
        const charges = liveInstallments.reduce((sum, i) => sum.plus(i.surchargeAmount), dec(0));
        const debt = active ? positive(s.finalPrice.plus(charges).minus(collected)) : dec(0);
        const installmentTotal = liveInstallments.reduce((sum, i) => sum.plus(i.totalAmount), dec(0));
        const installmentPaid = liveInstallments.reduce((sum, i) => sum.plus(i.paidAmount), dec(0));
        const paidCount = liveInstallments.filter(i => i.paidAmount.gte(i.totalAmount)).length;
        for (const i of s.installments) {
          const canceled = !active || i.status === 'CANCELED';
          const balance = canceled ? dec(0) : positive(i.totalAmount.minus(i.paidAmount));
          const overdue = !canceled && balance.gt(0) && i.dueDate.toISOString().slice(0, 10) < today;
          const status = canceled ? 'CANCELED' : balance.eq(0) ? 'PAID' : i.paidAmount.gt(0) ? 'PARTIALLY_PAID' : overdue ? 'OVERDUE' : 'PENDING';
          installments.push({ id: this.ref('installment', i.id), operationId: id, operationLabel: label, number: i.number, amount: num(i.amount), surchargeAmount: num(i.surchargeAmount), totalAmount: num(i.totalAmount), paidAmount: num(i.paidAmount), balance: num(balance), dueDate: i.dueDate, currency: i.currency, status, overdue });
        }
        for (const p of s.payments) {
          const ref = this.ref('payment', p.id);
          const target = s.installments.find(i => i.id === p.targetInstallmentId);
          payments.push({ id: ref, operationId: id, operationLabel: label, receiptNumber: p.receiptNumber, paidAt: p.paidAt, collectedAt: p.collectedAt,
            amount: num(p.amount), currency: p.currency, method: p.method, status: p.status, purpose: p.purpose === 'DOWN_PAYMENT' ? 'DOWN_PAYMENT' : 'COLLECTION',
            checkStatus: p.check?.status || null,
            installmentNumbers: [...new Set([...p.allocations.map(a => a.installment.number), ...(target ? [target.number] : [])])].sort((a, b) => a - b),
            receiptUrl: p.status === 'CONFIRMED' && active ? `/api/client-auth/payments/${ref}/receipt` : null,
          });
        }
        return { id, saleDate: s.saleDate, finalPrice: num(s.finalPrice), currency: s.currency, status: s.status, type: s.type,
          motorcycle: { brand: s.motorcycle.brand, model: s.motorcycle.model, year: s.motorcycle.year, photoUrl: s.motorcycle.photoPath ? `/api/client-auth/operations/${id}/photo` : null },
          totalPaid: num(collected), balance: num(debt), downPaymentAgreed: num(s.downPayment), downPaymentPaid: num(Prisma.Decimal.min(s.downPayment, positive(collected.minus(allocated)))), financedAmount: num(s.financedAmount),
          installmentsCount: s.installments.length, paidInstallments: paidCount,
          progress: active ? (installmentTotal.gt(0) ? Number(Prisma.Decimal.min(installmentPaid.div(installmentTotal).mul(100), 100).toFixed(1)) : s.finalPrice.gt(0) ? Number(Prisma.Decimal.min(collected.div(s.finalPrice).mul(100), 100).toFixed(1)) : 0) : 0,
        };
      });
      const totals = (['ARS', 'USD'] as const).filter(currency => operations.some(o => o.currency === currency && o.status === 'CONFIRMED')).map(currency => {
        const ops = operations.filter(o => o.currency === currency && o.status === 'CONFIRMED');
        const due = installments.filter(i => i.currency === currency && i.balance > 0 && i.status !== 'CANCELED').sort((a, b) => a.dueDate.getTime() - b.dueDate.getTime() || a.number - b.number);
        const overdue = due.filter(i => i.overdue);
        return { currency, pending: num(ops.reduce((sum, o) => sum.plus(o.balance), dec(0))), totalPaid: num(ops.reduce((sum, o) => sum.plus(o.totalPaid), dec(0))), overdueCount: overdue.length, overdueAmount: num(overdue.reduce((sum, i) => sum.plus(i.balance), dec(0))), nextDue: due.find(i => !i.overdue) || null };
      });
      const config = await tx.systemSetting.findUnique({ where: { key: 'agency.portal.contact' } });
      const phone = (config?.value as any)?.whatsappNumber ?? process.env.AGENCY_WHATSAPP_NUMBER ?? '';
      return { financialModulesAvailable: true, updatedAt: new Date().toISOString(), totals,
        contact: { whatsappUrl: /^\d{10,15}$/.test(phone) ? `https://wa.me/${phone}` : null },
        sections: { operations, installments, payments: payments.sort((a, b) => b.paidAt.getTime() - a.paidAt.getTime()), debts: installments.filter(i => i.balance > 0) },
      };
    }, { isolationLevel: 'RepeatableRead' });
  }

  async photo(clientId: string, reference: string) {
    const sales = await this.prisma.sale.findMany({ where: { clientId }, select: { id: true, motorcycle: { select: { photoPath: true } } } });
    const filename = sales.find(s => this.ref('sale', s.id) === reference)?.motorcycle.photoPath;
    if (!filename || path.basename(filename) !== filename) throw new NotFoundException('Fotografía no disponible.');
    try {
      const buffer = await readFile(path.join(path.resolve(process.env.MOTORCYCLE_PHOTO_DIR || 'storage/motorcycles'), filename));
      const mime = filename.endsWith('.png') ? 'image/png' : filename.endsWith('.webp') ? 'image/webp' : 'image/jpeg';
      return { buffer, mime };
    } catch { throw new NotFoundException('Fotografía no disponible.'); }
  }

  async receipt(clientId: string, reference: string) {
    return this.prisma.$transaction(async tx => {
      const owned = await tx.payment.findMany({ where: { sale: { clientId, status: 'CONFIRMED' }, status: 'CONFIRMED' }, select: { id: true } });
      const id = owned.find(p => this.ref('payment', p.id) === reference)?.id;
      if (!id) throw new NotFoundException('Recibo no disponible.');
      const p = await tx.payment.findFirst({ where: { id, status: 'CONFIRMED', sale: { clientId, status: 'CONFIRMED' } }, select: {
        receiptNumber: true, amount: true, currency: true, method: true, paidAt: true, collectedAt: true, purpose: true,
        sale: { select: { client: { select: { firstName: true, lastName: true } }, motorcycle: { select: { brand: true, model: true } } } },
        allocations: { select: { amount: true, installment: { select: { number: true } } } },
      } });
      if (!p) throw new NotFoundException('Recibo no disponible.');
      const money = (value: Prisma.Decimal) => escapeHtml(new Intl.NumberFormat('es-AR', { style: 'currency', currency: p.currency }).format(num(value)));
      const date = (d: Date) => escapeHtml(new Intl.DateTimeFormat('es-AR', { timeZone: 'America/Argentina/Buenos_Aires', dateStyle: 'medium' }).format(d));
      const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Recibo ${escapeHtml(p.receiptNumber)} · SF MOTOS</title><style>body{font:16px system-ui;color:#16202d;background:#f6f7f9;margin:0;padding:24px}main{max-width:640px;margin:auto;background:white;padding:32px;border-top:5px solid #c81e1e;border-radius:12px}h1{font-size:24px}dt{color:#58616d;margin-top:18px}dd{margin:4px 0;overflow-wrap:anywhere}.amount{font-size:32px;font-weight:700}small{display:block;margin-top:28px;color:#58616d}@media(max-width:440px){body{padding:12px}main{padding:20px}.amount{font-size:26px}}@media print{body{background:white;padding:0}main{max-width:none}}</style></head><body><main><img src="/logo-sf-motos.jpeg" width="64" height="64" alt="SF MOTOS"><h1>Recibo interno</h1><p>${escapeHtml(p.receiptNumber)} · Pago confirmado</p><p class="amount">${money(p.amount)} ${p.currency}</p><dl><dt>Cliente</dt><dd>${escapeHtml(p.sale.client.firstName)} ${escapeHtml(p.sale.client.lastName)}</dd><dt>Moto</dt><dd>${escapeHtml(p.sale.motorcycle.brand)} ${escapeHtml(p.sale.motorcycle.model)}</dd><dt>Fecha del pago</dt><dd>${date(p.paidAt)}</dd>${p.collectedAt ? `<dt>Acreditación</dt><dd>${date(p.collectedAt)}</dd>` : ''}<dt>Medio de pago</dt><dd>${escapeHtml(methods[p.method])}</dd><dt>Aplicación</dt><dd>${p.purpose === 'DOWN_PAYMENT' ? 'Anticipo' : p.allocations.length ? p.allocations.map(a => `Cuota ${a.installment.number}: ${money(a.amount)}`).join('<br>') : 'Pago de la operación'}</dd></dl><small>Comprobante interno, no válido como factura fiscal. Generado desde los registros reales el ${date(new Date())}. Estado válido al momento de emisión. Una reversión posterior deja sin efecto el pago; consultá tu portal para conocer el estado actualizado.</small></main></body></html>`;
      return { html, filename: `recibo-${p.receiptNumber.replace(/[^A-Za-z0-9_-]/g, '')}.html` };
    }, { isolationLevel: 'RepeatableRead' });
  }
}
