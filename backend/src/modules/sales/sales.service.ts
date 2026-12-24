import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuditAction, Currency, PaymentMethod, PaymentStatus, Prisma, SaleStatus, SaleType } from '@prisma/client';
import { randomBytes } from 'crypto';
import { mkdir, readFile, unlink, writeFile } from 'fs/promises';
import path from 'path';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { CreateSaleDto, SalePaymentInputDto } from './dto/create-sale.dto';
import { ListSalesQueryDto } from './dto/list-sales.dto';
import { CancelSaleDto } from './dto/cancel-sale.dto';
import { FinanceService } from '../finance/finance.service';

const SALE_SELECT = {
  id: true,
  saleNumber: true,
  clientId: true,
  motorcycleId: true,
  type: true,
  status: true,
  listPrice: true,
  finalPrice: true,
  downPayment: true,
  financedAmount: true,
  installmentsCount: true,
  currency: true,
  saleDate: true,
  notes: true,
  idempotencyKey: true,
  cancelledAt: true,
  cancelReason: true,
  createdAt: true,
  updatedAt: true,
  client: { select: { id: true, publicCode: true, firstName: true, lastName: true, documentNumber: true, phone: true } },
  motorcycle: {
    select: {
      id: true,
      internalCode: true,
      brand: true,
      model: true,
      year: true,
      plate: true,
      condition: true,
      purchasePrice: true,
      currency: true,
      salePrice: true,
    },
  },
} satisfies Prisma.SaleSelect;

function storageDir() {
  return path.resolve(process.env.PAYMENT_PROOF_DIR || path.join('storage', 'payments'));
}
const MAX_PROOF_BYTES = 3 * 1024 * 1024;

function money(value: Prisma.Decimal | string | number) {
  return new Prisma.Decimal(value);
}
function dec2(value: Prisma.Decimal) {
  return Number(value.toFixed(2));
}
function parseDateOnly(value: string) {
  return new Date(`${value}T00:00:00.000Z`);
}
function todayArgentinaDate() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Argentina/Buenos_Aires',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === 'year')?.value;
  const m = parts.find((p) => p.type === 'month')?.value;
  const d = parts.find((p) => p.type === 'day')?.value;
  return new Date(`${y}-${m}-${d}T00:00:00.000Z`);
}

function serializePayment(p: any) {
  return {
    id: p.id,
    receiptNumber: p.receiptNumber,
    saleId: p.saleId,
    method: p.method,
    status: p.status,
    amount: dec2(p.amount),
    currency: p.currency,
    paidAt: p.paidAt,
    collectedAt: p.collectedAt,
    reference: p.reference,
    notes: p.notes,
    hasProof: Boolean(p.proofPath),
    proofUrl: p.proofPath ? `/sales/payments/${p.id}/proof` : null,
    voidedAt: p.voidedAt,
    voidReason: p.voidReason,
    createdAt: p.createdAt,
    check: p.check
      ? {
          id: p.check.id,
          number: p.check.number,
          bankName: p.check.bankName,
          issuerName: p.check.issuerName,
          amount: dec2(p.check.amount),
          currency: p.check.currency,
          issueDate: p.check.issueDate,
          dueDate: p.check.dueDate,
          status: p.check.status,
          hasPhoto: Boolean(p.check.photoPath),
          photoUrl: p.check.photoPath ? `/sales/checks/${p.check.id}/photo` : null,
        }
      : null,
    allocations: (p.allocations || []).map((a: any) => ({
      id: a.id,
      installmentId: a.installmentId,
      amount: dec2(a.amount),
      installmentNumber: a.installment?.number ?? null,
    })),
  };
}

function computeSaleTotals(sale: any) {
  const collected = (sale.payments || [])
    .filter((p: any) => p.status === 'CONFIRMED')
    .reduce((acc: Prisma.Decimal, p: any) => acc.plus(p.amount), new Prisma.Decimal(0));
  const pendingCollection = (sale.payments || [])
    .filter((p: any) => p.status === 'PENDING_COLLECTION')
    .reduce((acc: Prisma.Decimal, p: any) => acc.plus(p.amount), new Prisma.Decimal(0));
  const finalPrice = new Prisma.Decimal(sale.finalPrice);
  const balance = Prisma.Decimal.max(finalPrice.minus(collected), new Prisma.Decimal(0));
  return {
    totalCollected: dec2(collected),
    totalPendingCollection: dec2(pendingCollection),
    balance: dec2(balance),
    isFullyPaid: balance.lte(0) && collected.gt(0),
  };
}

@Injectable()
export class SalesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly finance: FinanceService,
  ) {}

  private async saveProof(fileId: string, data: string, prefix: string): Promise<string> {
    const match = /^data:(image\/(jpeg|jpg|png|webp)|application\/pdf);base64,([A-Za-z0-9+/=\r\n]+)$/.exec(data);
    if (!match) throw new BadRequestException('El comprobante debe ser JPG, PNG, WebP o PDF.');
    const isPdf = match[1] === 'application/pdf';
    const ext = isPdf ? 'pdf' : (match[2] === 'jpeg' ? 'jpg' : match[2]);
    const buffer = Buffer.from(match[3].replace(/\r?\n/g, ''), 'base64');
    if (buffer.length === 0 || buffer.length > MAX_PROOF_BYTES) {
      throw new BadRequestException('El comprobante es demasiado grande o está vacío.');
    }
    const png = buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    const jpeg = buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    const webp = buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP';
    const pdf = buffer.subarray(0, 4).toString('ascii') === '%PDF';
    const valid = (ext === 'png' && png) || (ext === 'jpg' && jpeg) || (ext === 'webp' && webp) || (ext === 'pdf' && pdf);
    if (!valid) throw new BadRequestException('El contenido del comprobante no es válido.');
    await mkdir(storageDir(), { recursive: true });
    const fileName = `${prefix}-${fileId}-${randomBytes(6).toString('hex')}.${ext}`;
    await writeFile(path.join(storageDir(), fileName), buffer, { mode: 0o600 });
    return fileName;
  }

  private async removeProof(filePath: string | null | undefined) {
    if (!filePath) return;
    const safe = path.basename(filePath);
    if (!/^[a-z]+-[0-9a-f-]{36}-[0-9a-f]{12}\.(jpg|png|webp|pdf)$/i.test(safe)) return;
    await unlink(path.join(storageDir(), safe)).catch(() => undefined);
  }

  async getProof(paymentId: string): Promise<{ buffer: Buffer; mime: string }> {
    const payment = await this.prisma.payment.findUnique({ where: { id: paymentId }, select: { proofPath: true } });
    if (!payment?.proofPath) throw new NotFoundException('Comprobante no disponible.');
    return this.readStoredFile(payment.proofPath);
  }

  async getCheckPhoto(checkId: string): Promise<{ buffer: Buffer; mime: string }> {
    const check = await this.prisma.check.findUnique({ where: { id: checkId }, select: { photoPath: true } });
    if (!check?.photoPath) throw new NotFoundException('Foto del cheque no disponible.');
    return this.readStoredFile(check.photoPath);
  }

  private async readStoredFile(filePath: string) {
    const fullPath = path.join(storageDir(), path.basename(filePath));
    const dir = storageDir();
    if (!fullPath.startsWith(dir + path.sep)) throw new NotFoundException('Archivo no disponible.');
    try {
      const buffer = await readFile(fullPath);
      const ext = path.extname(fullPath).toLowerCase();
      const mime = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : ext === '.pdf' ? 'application/pdf' : 'image/jpeg';
      return { buffer, mime };
    } catch {
      throw new NotFoundException('Archivo no disponible.');
    }
  }

  private normalizePaymentMethod(method: string): PaymentMethod {
    if (method === 'CASH' || method === 'BANK_TRANSFER' || method === 'CHECK') return method;
    throw new BadRequestException('Medio de pago no válido.');
  }

  private validatePaymentInput(input: SalePaymentInputDto, saleCurrency: Currency, maxAmount: Prisma.Decimal, label: string) {
    if (input.currency !== saleCurrency) {
      throw new BadRequestException(`${label}: la moneda del pago debe coincidir con la moneda de la venta (${saleCurrency}).`);
    }
    const amount = money(input.amount);
    if (amount.lte(0)) throw new BadRequestException(`${label}: el importe debe ser mayor que cero.`);
    if (amount.gt(maxAmount)) throw new BadRequestException(`${label}: el importe supera el saldo permitido.`);

    if (input.method === 'BANK_TRANSFER') {
      if (!input.reference?.trim()) throw new BadRequestException(`${label}: indicá la referencia de la transferencia.`);
    }
    if (input.method === 'CHECK') {
      if (!input.checkNumber?.trim()) throw new BadRequestException(`${label}: indicá el número de cheque.`);
      if (!input.checkBank?.trim()) throw new BadRequestException(`${label}: indicá el banco del cheque.`);
      if (!input.checkDueDate) throw new BadRequestException(`${label}: indicá la fecha de vencimiento del cheque.`);
      if (!input.checkPhotoData) throw new BadRequestException(`${label}: adjuntá la fotografía del cheque.`);
    }
  }

  private async createPaymentRecord(
    tx: Prisma.TransactionClient,
    params: {
      saleId: string;
      actorId: string;
      saleCurrency: Currency;
      input: SalePaymentInputDto;
      idempotencyKey?: string | null;
      allocations?: Array<{ installmentId: string; amount: Prisma.Decimal }>;
      label: string;
    },
  ) {
    const { input, saleCurrency, saleId, actorId, allocations, label } = params;
    const amount = money(input.amount);
    const method = this.normalizePaymentMethod(input.method);
    const isCheck = method === 'CHECK';
    const status: PaymentStatus = isCheck ? 'PENDING_COLLECTION' : 'CONFIRMED';
    const paidAt = parseDateOnly(input.paidAt);
    const collectedAt = isCheck ? null : paidAt;
    const account = await this.finance.compatibleAccount(tx, input.accountId, saleCurrency, method);

    const proofPath = input.proofData ? await this.saveProof(`${saleId}-proof`, input.proofData, 'proof') : null;

    const [{ sequence }] = await tx.$queryRaw<Array<{ sequence: bigint }>>`SELECT nextval('"Payment_receipt_seq"') AS sequence`;
    const receiptNumber = `REC-${sequence.toString().padStart(6, '0')}`;

    const payment = await tx.payment.create({
      data: {
        receiptNumber,
        purpose: label === 'Anticipo' ? 'DOWN_PAYMENT' : 'COLLECTION',
        targetInstallmentId: (input as any).installmentId || null,
        accountId: account.id,
        saleId,
        method,
        status,
        amount,
        currency: saleCurrency,
        paidAt,
        collectedAt,
        reference: input.reference?.trim() || null,
        notes: input.notes?.trim() || null,
        proofPath,
        registeredById: actorId,
        idempotencyKey: params.idempotencyKey || null,
      },
    });

    if (isCheck) {
      const photoPath = await this.saveProof(payment.id, input.checkPhotoData!, 'check');
      const duplicate = await tx.check.findFirst({ where: { number: input.checkNumber!.trim(), bankName: input.checkBank?.trim() || null, currency: saleCurrency, type: 'RECEIVED', status: { not: 'CANCELED' } } });
      if (duplicate) throw new ConflictException('El cheque ya está registrado.');
      const check = await tx.check.create({
        data: {
          type: 'RECEIVED',
          status: 'PENDING',
          number: input.checkNumber!.trim(),
          bankName: input.checkBank?.trim() || null,
          issuerName: input.checkIssuer?.trim() || null,
          amount,
          currency: saleCurrency,
          issueDate: input.checkIssueDate ? parseDateOnly(input.checkIssueDate) : null,
          dueDate: parseDateOnly(input.checkDueDate!),
          paymentId: payment.id,
          accountId: account.id,
          photoPath,
          notes: input.notes?.trim() || null,
        },
      });
      await this.finance.post(tx, { accountId: account.id, currency: saleCurrency, direction: 'INCOME', type: 'CHECK_CUSTODY_IN', amount, occurredAt: new Date(), description: `Cartera: ${receiptNumber}`, createdById: actorId, sourceType: 'CHECK', sourceId: check.id, paymentId: payment.id, checkId: check.id, saleId, idempotencyKey: `payment:${payment.id}:custody` });
      await this.audit.log({ actorUserId: actorId, actorType: 'ADMIN_USER', action: 'CHECK_CREATED', entityType: 'Check', entityId: check.id, summary: `Cheque recibido vinculado a ${receiptNumber}.`, after: { status: check.status, paymentId: payment.id, accountId: account.id, amount: amount.toFixed(2), currency: saleCurrency } }, tx);
    } else {
      await this.finance.post(tx, { accountId: account.id, currency: saleCurrency, direction: 'INCOME', type: allocations?.length ? 'INSTALLMENT_COLLECTION' : 'SALE_COLLECTION', amount, occurredAt: paidAt, description: `Cobro ${receiptNumber}`, createdById: actorId, sourceType: 'PAYMENT', sourceId: payment.id, paymentId: payment.id, saleId, paymentMethod: method, idempotencyKey: `payment:${payment.id}:collection` });
    }

    // Solo los pagos efectivamente cobrados se imputan a cuotas.
    // Los cheques pendientes quedan registrados pero no impactan saldo cobrado ni estado de cuota.
    if (status === 'CONFIRMED') {
      for (const alloc of allocations || []) {
        await tx.paymentAllocation.create({
          data: { paymentId: payment.id, installmentId: alloc.installmentId, amount: alloc.amount },
        });
        const inst = await tx.saleInstallment.findUniqueOrThrow({ where: { id: alloc.installmentId } });
        const newPaid = new Prisma.Decimal(inst.paidAmount).plus(alloc.amount);
        const total = new Prisma.Decimal(inst.totalAmount);
        if (newPaid.gt(total)) throw new BadRequestException(`${label}: la imputación supera el saldo de la cuota ${inst.number}.`);
        const fullyCovered = newPaid.gte(total);
        await tx.saleInstallment.update({
          where: { id: inst.id },
          data: {
            paidAmount: newPaid,
            status: fullyCovered ? 'PAID' : 'PARTIALLY_PAID',
            paidAt: fullyCovered ? paidAt : inst.paidAt,
          },
        });
      }
    }

    return payment;
  }

  async create(dto: CreateSaleDto, actorId: string, ip?: string | null, ua?: string | null) {
    if (!dto.idempotencyKey?.trim()) throw new BadRequestException('Se requiere clave de idempotencia.');

    const finalPrice = money(dto.finalPrice);
    const saleDate = parseDateOnly(dto.saleDate);

    return this.finance.execute('sale.create', dto, actorId, async (tx) => {
      // Lock motorcycle row to prevent duplicate sales.
      await tx.$queryRaw`SELECT id FROM "Motorcycle" WHERE id = ${dto.motorcycleId}::uuid FOR UPDATE`;
      const motorcycle = await tx.motorcycle.findUnique({ where: { id: dto.motorcycleId } });
      if (!motorcycle) throw new NotFoundException('La moto seleccionada no existe.');
      if (motorcycle.status !== 'AVAILABLE') {
        throw new ConflictException('La moto seleccionada no está disponible para la venta.');
      }
      if (motorcycle.currency !== dto.currency) {
        throw new BadRequestException('La moneda de la venta debe coincidir con la moneda de la moto.');
      }

      const client = await tx.client.findUnique({ where: { id: dto.clientId }, select: { id: true, status: true, firstName: true, lastName: true } });
      if (!client) throw new NotFoundException('El cliente seleccionado no existe.');
      if (client.status !== 'ACTIVE') throw new BadRequestException('El cliente seleccionado no está activo.');

      const [{ sequence }] = await tx.$queryRaw<Array<{ sequence: bigint }>>`SELECT nextval('"Sale_number_seq"') AS sequence`;
      const saleNumber = `VTA-${sequence.toString().padStart(6, '0')}`;

      let downPayment = new Prisma.Decimal(0);
      let financedAmount = new Prisma.Decimal(0);
      let installmentsCount: number | null = null;
      const installmentRows: Array<{ number: number; dueDate: Date; amount: Prisma.Decimal; totalAmount: Prisma.Decimal }> = [];

      if (dto.type === 'FINANCED') {
        downPayment = money(dto.downPayment || '0');
        if (downPayment.lt(0) || downPayment.gt(finalPrice)) {
          throw new BadRequestException('El anticipo debe ser mayor o igual a cero y no puede superar el precio final.');
        }
        financedAmount = finalPrice.minus(downPayment);
        const installments = dto.installments || [];
        if (installments.length < 1) throw new BadRequestException('Cargá al menos una cuota para una venta financiada.');
        if (financedAmount.lte(0)) throw new BadRequestException('El importe financiado debe ser mayor que cero.');
        installmentsCount = installments.length;

        const seen = new Set<number>();
        let sum = new Prisma.Decimal(0);
        for (const inst of installments) {
          if (seen.has(inst.number)) throw new BadRequestException('Hay cuotas con número duplicado.');
          seen.add(inst.number);
          const amount = money(inst.amount);
          sum = sum.plus(amount);
          installmentRows.push({
            number: inst.number,
            dueDate: parseDateOnly(inst.dueDate),
            amount,
            totalAmount: amount,
          });
        }
        // Validate sequential 1..N
        for (let i = 1; i <= installments.length; i++) {
          if (!seen.has(i)) throw new BadRequestException('Las cuotas deben numerarse de forma correlativa desde 1.');
        }
        if (!sum.equals(financedAmount)) {
          throw new BadRequestException(`La suma de las cuotas (${sum.toFixed(2)}) debe coincidir con el importe financiado (${financedAmount.toFixed(2)}).`);
        }
      } else {
        if (dto.installments?.length) throw new BadRequestException('Una venta de contado no debe incluir cuotas.');
        if (dto.downPayment && money(dto.downPayment).gt(0)) throw new BadRequestException('Una venta de contado no usa anticipo financiado.');
      }

      const sale = await tx.sale.create({
        data: {
          saleNumber,
          clientId: dto.clientId,
          motorcycleId: dto.motorcycleId,
          type: dto.type as SaleType,
          status: 'CONFIRMED',
          listPrice: motorcycle.salePrice,
          finalPrice,
          downPayment,
          financedAmount,
          installmentsCount,
          currency: dto.currency as Currency,
          saleDate,
          notes: dto.notes?.trim() || null,
          idempotencyKey: dto.idempotencyKey || null,
          createdById: actorId,
        },
      });

      for (const row of installmentRows.sort((a, b) => a.number - b.number)) {
        await tx.saleInstallment.create({
          data: {
            saleId: sale.id,
            number: row.number,
            dueDate: row.dueDate,
            amount: row.amount,
            paidAmount: new Prisma.Decimal(0),
            surchargeAmount: new Prisma.Decimal(0),
            totalAmount: row.totalAmount,
            currency: dto.currency as Currency,
            status: 'PENDING',
          },
        });
      }

      // Payments at sale time
      if (dto.type === 'CASH' && dto.cashPayment) {
        this.validatePaymentInput(dto.cashPayment, dto.currency as Currency, finalPrice, 'Pago de contado');
        await this.createPaymentRecord(tx, {
          saleId: sale.id,
          actorId,
          saleCurrency: dto.currency as Currency,
          input: dto.cashPayment,
          idempotencyKey: dto.idempotencyKey ? `${dto.idempotencyKey}:cash-payment` : null,
          label: 'Pago de contado',
        });
      }

      if (dto.type === 'FINANCED' && downPayment.gt(0) && dto.downPaymentPayment) {
        const dp = dto.downPaymentPayment;
        this.validatePaymentInput(dp, dto.currency as Currency, downPayment, 'Anticipo');
        const dpAmount = money(dp.amount);
        if (!dpAmount.equals(downPayment)) {
          throw new BadRequestException('El importe del pago del anticipo debe coincidir con el anticipo informado.');
        }
        await this.createPaymentRecord(tx, {
          saleId: sale.id,
          actorId,
          saleCurrency: dto.currency as Currency,
          input: dp,
          idempotencyKey: dto.idempotencyKey ? `${dto.idempotencyKey}:down-payment` : null,
          label: 'Anticipo',
        });
      }
      if (dto.type === 'FINANCED' && downPayment.gt(0) && !dto.downPaymentPayment) {
        // Anticipo acordado pero no cobrado todavía: se deja como parte del plan (deuda/pago pendiente de registrar).
      }

      await tx.motorcycle.update({ where: { id: motorcycle.id }, data: { status: 'SOLD' } });

      await this.audit.log({
        actorUserId: actorId,
        actorType: 'ADMIN_USER',
        action: 'SALE_CREATED',
        entityType: 'Sale',
        entityId: sale.id,
        summary: `Venta ${saleNumber} registrada (${dto.type === 'CASH' ? 'contado' : 'financiada'}) para ${client.firstName} ${client.lastName}.`,
        after: {
          saleNumber,
          type: dto.type,
          clientId: dto.clientId,
          motorcycleId: dto.motorcycleId,
          listPrice: motorcycle.salePrice.toFixed(2),
          finalPrice: finalPrice.toFixed(2),
          currency: dto.currency,
          downPayment: downPayment.toFixed(2),
          financedAmount: financedAmount.toFixed(2),
          installmentsCount,
        },
        ipAddress: ip,
        userAgent: ua,
      }, tx);

      return this.getByIdTx(tx, sale.id);
    });
  }


  private async getByIdTx(tx: Prisma.TransactionClient, id: string) {
    const sale = await tx.sale.findUnique({
      where: { id },
      select: {
        ...SALE_SELECT,
        installments: { orderBy: { number: 'asc' }, include: { payments: false } },
        payments: {
          orderBy: { paidAt: 'desc' },
          include: { check: true, allocations: { include: { installment: { select: { number: true } } } } },
        },
      },
    });
    if (!sale) throw new NotFoundException('Venta no encontrada.');
    return this.serializeSaleDetail({ ...sale, unitCosts: await this.finance.unitCosts(tx, sale.motorcycleId, sale.currency) });
  }

  async getById(id: string) {
    const sale = await this.prisma.sale.findUnique({
      where: { id },
      select: {
        ...SALE_SELECT,
        installments: { orderBy: { number: 'asc' } },
        payments: {
          orderBy: [{ paidAt: 'desc' }, { createdAt: 'desc' }],
          include: { check: true, allocations: { include: { installment: { select: { number: true } } } } },
        },
      },
    });
    if (!sale) throw new NotFoundException('Venta no encontrada.');
    return this.serializeSaleDetail({ ...sale, unitCosts: await this.finance.unitCosts(this.prisma, sale.motorcycleId, sale.currency) });
  }

  private serializeSaleDetail(sale: any) {
    const totals = computeSaleTotals(sale);
    const purchasePrice = sale.motorcycle.purchasePrice ? dec2(sale.motorcycle.purchasePrice) : null;
    const referenceSalePrice = sale.motorcycle.salePrice ? dec2(sale.motorcycle.salePrice) : null;
    const grossProfit =
      purchasePrice !== null && sale.motorcycle.currency === sale.currency && sale.unitCosts.comparable
        ? Number((sale.finalPrice.minus(sale.motorcycle.purchasePrice).minus(sale.unitCosts.total)).toFixed(2))
        : null;
    const costWarning =
      purchasePrice !== null && sale.motorcycle.currency === sale.currency && new Prisma.Decimal(sale.finalPrice).lt(sale.motorcycle.purchasePrice);

    const installments = (sale.installments || []).map((inst: any) => this.serializeInstallment(inst));

    return {
      sale: {
        id: sale.id,
        saleNumber: sale.saleNumber,
        type: sale.type,
        status: sale.status,
        listPrice: dec2(sale.listPrice),
        finalPrice: dec2(sale.finalPrice),
        downPayment: dec2(sale.downPayment),
        financedAmount: dec2(sale.financedAmount),
        installmentsCount: sale.installmentsCount,
        currency: sale.currency,
        saleDate: sale.saleDate,
        notes: sale.notes,
        cancelledAt: sale.cancelledAt,
        cancelReason: sale.cancelReason,
        createdAt: sale.createdAt,
      },
      client: sale.client,
      motorcycle: {
        id: sale.motorcycle.id,
        internalCode: sale.motorcycle.internalCode,
        brand: sale.motorcycle.brand,
        model: sale.motorcycle.model,
        year: sale.motorcycle.year,
        plate: sale.motorcycle.plate,
        condition: sale.motorcycle.condition,
      },
      totals,
      pricing: {
        listPrice: dec2(sale.listPrice),
        finalPrice: dec2(sale.finalPrice),
        purchasePrice,
        referenceSalePrice,
        grossProfit,
        additionalCosts: sale.unitCosts.items,
        additionalCostsTotal: Number(sale.unitCosts.total.toFixed(2)),
        grossProfitLabel: purchasePrice === null ? 'Costo desconocido' : 'Ganancia bruta estimada',
        costWarning,
      },
      installments,
      payments: (sale.payments || []).map(serializePayment),
    };
  }

  private serializeInstallment(inst: any) {
    const paid = new Prisma.Decimal(inst.paidAmount);
    const total = new Prisma.Decimal(inst.totalAmount);
    const balance = Prisma.Decimal.max(total.minus(paid), new Prisma.Decimal(0));
    const today = todayArgentinaDate();
    const due = new Date(inst.dueDate);
    const isOverdue = inst.status !== 'PAID' && inst.status !== 'CANCELED' && due < today;
    const effectiveStatus = isOverdue && inst.status === 'PENDING' ? 'OVERDUE' : inst.status;
    return {
      id: inst.id,
      saleId: inst.saleId,
      number: inst.number,
      dueDate: inst.dueDate,
      amount: dec2(inst.amount),
      paidAmount: dec2(paid),
      surchargeAmount: dec2(inst.surchargeAmount),
      totalAmount: dec2(total),
      balance: dec2(balance),
      currency: inst.currency,
      status: effectiveStatus,
      storedStatus: inst.status,
      paidAt: inst.paidAt,
      isOverdue,
    };
  }

  async list(query: ListSalesQueryDto) {
    const where: Prisma.SaleWhereInput = {};
    const status = query.status || 'ALL';
    if (status !== 'ALL') where.status = status as SaleStatus;
    if (query.type) where.type = query.type as SaleType;
    if (query.clientId) where.clientId = query.clientId;

    const q = query.q?.trim();
    if (q) {
      where.OR = [
        { saleNumber: { contains: q, mode: 'insensitive' } },
        { client: { firstName: { contains: q, mode: 'insensitive' } } },
        { client: { lastName: { contains: q, mode: 'insensitive' } } },
        { client: { documentNumber: { contains: q, mode: 'insensitive' } } },
        { motorcycle: { brand: { contains: q, mode: 'insensitive' } } },
        { motorcycle: { model: { contains: q, mode: 'insensitive' } } },
        { motorcycle: { internalCode: { contains: q, mode: 'insensitive' } } },
      ];
    }

    const page = query.page || 1;
    const limit = query.limit || 10;
    const [total, items] = await this.prisma.$transaction([
      this.prisma.sale.count({ where }),
      this.prisma.sale.findMany({
        where,
        select: {
          ...SALE_SELECT,
          payments: { where: { status: { in: ['CONFIRMED', 'PENDING_COLLECTION'] } }, select: { amount: true, status: true } },
        },
        orderBy: [{ saleDate: 'desc' }, { createdAt: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

    return {
      items: items.map((sale) => {
        const totals = computeSaleTotals(sale);
        return {
          id: sale.id,
          saleNumber: sale.saleNumber,
          saleDate: sale.saleDate,
          type: sale.type,
          status: sale.status,
          currency: sale.currency,
          listPrice: dec2(sale.listPrice),
          finalPrice: dec2(sale.finalPrice),
          ...totals,
          client: sale.client,
          motorcycle: {
            id: sale.motorcycle.id,
            internalCode: sale.motorcycle.internalCode,
            brand: sale.motorcycle.brand,
            model: sale.motorcycle.model,
            year: sale.motorcycle.year,
          },
        };
      }),
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    };
  }

  async options() {
    const [clients, motorcycles] = await Promise.all([
      this.prisma.client.findMany({
        where: { status: 'ACTIVE' },
        select: { id: true, publicCode: true, firstName: true, lastName: true, documentNumber: true },
        orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
        take: 500,
      }),
      this.prisma.motorcycle.findMany({
        where: { status: 'AVAILABLE' },
        select: {
          id: true, internalCode: true, brand: true, model: true, year: true, plate: true,
          salePrice: true, purchasePrice: true, currency: true, condition: true,
        },
        orderBy: [{ brand: 'asc' }, { model: 'asc' }],
        take: 500,
      }),
    ]);
    return {
      clients,
      motorcycles: motorcycles.map((m) => ({
        ...m,
        salePrice: dec2(m.salePrice),
        purchasePrice: m.purchasePrice ? dec2(m.purchasePrice) : null,
      })),
    };
  }

  async cancel(id: string, dto: CancelSaleDto, actorId: string, ip?: string | null, ua?: string | null) {
    return this.finance.execute(`sale.cancel:${id}`, dto, actorId, async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Sale" WHERE id = ${id}::uuid FOR UPDATE`;
      const sale = await tx.sale.findUnique({
        where: { id },
        include: { payments: { where: { status: { in: ['CONFIRMED', 'PENDING_COLLECTION'] } } }, installments: true, motorcycle: true },
      });
      if (!sale) throw new NotFoundException('Venta no encontrada.');
      if (sale.status === 'CANCELLED') throw new BadRequestException('La venta ya se encuentra anulada.');
      if (sale.payments.length > 0) {
        throw new BadRequestException('No se puede anular una venta con pagos registrados. Anul? o revert? los pagos primero.');
      }

      const cancelledAt = new Date();
      await tx.sale.update({
        where: { id },
        data: { status: 'CANCELLED', cancelledAt, cancelReason: dto.reason?.trim() || null, cancelledById: actorId },
      });
      await tx.saleInstallment.updateMany({ where: { saleId: id }, data: { status: 'CANCELED' } });
      // Liberar moto solo si sigue marcada como vendida por esta operaci?n.
      if (sale.motorcycle.status === 'SOLD') {
        await tx.motorcycle.update({ where: { id: sale.motorcycleId }, data: { status: 'AVAILABLE' } });
      }

      await this.audit.log({
        actorUserId: actorId,
        actorType: 'ADMIN_USER',
        action: 'SALE_CANCELLED',
        entityType: 'Sale',
        entityId: id,
        summary: `Venta ${sale.saleNumber} anulada.`,
        before: { status: sale.status },
        after: { status: 'CANCELLED', reason: dto.reason?.trim() || null },
        ipAddress: ip,
        userAgent: ua,
      }, tx);

      return this.getByIdTx(tx, id);
    });
  }
  async registerPayment(saleId: string, dto: any, actorId: string, ip?: string | null, ua?: string | null) {
    if (!dto.idempotencyKey?.trim()) throw new BadRequestException('Se requiere clave de idempotencia.');
    return this.finance.execute(`sale.payment:${saleId}`, dto, actorId, async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Sale" WHERE id = ${saleId}::uuid FOR UPDATE`;
      const sale = await tx.sale.findUnique({
        where: { id: saleId },
        include: { installments: { orderBy: { number: 'asc' } }, payments: { where: { status: { in: ['CONFIRMED', 'PENDING_COLLECTION'] } }, include: { allocations: true } } },
      });
      if (!sale) throw new NotFoundException('Venta no encontrada.');
      if (sale.status === 'CANCELLED') throw new BadRequestException('No se pueden registrar pagos en una venta anulada.');

      const collected = sale.payments.filter((p) => p.status === 'CONFIRMED').reduce((acc, p) => acc.plus(p.amount), new Prisma.Decimal(0));
      const pending = sale.payments.filter((p) => p.status === 'PENDING_COLLECTION').reduce((acc, p) => acc.plus(p.amount), new Prisma.Decimal(0));
      const remaining = new Prisma.Decimal(sale.finalPrice).minus(collected);
      const amount = money(dto.amount);
      if (remaining.lte(0)) throw new BadRequestException('La venta ya se encuentra totalmente cobrada.');
      if (amount.gt(remaining)) throw new BadRequestException('El importe supera el saldo pendiente de la venta.');

      this.validatePaymentInput(dto, sale.currency, remaining, 'Pago');

      let allocations: Array<{ installmentId: string; amount: Prisma.Decimal }> = [];
      const method = this.normalizePaymentMethod(dto.method);
      const willBeConfirmed = method !== 'CHECK';

      if (willBeConfirmed) {
        if (dto.installmentId) {
          const inst = sale.installments.find((i) => i.id === dto.installmentId);
          if (!inst) throw new BadRequestException('La cuota seleccionada no pertenece a esta venta.');
          const instBalance = new Prisma.Decimal(inst.totalAmount).minus(inst.paidAmount);
          if (amount.gt(instBalance)) throw new BadRequestException('El importe supera el saldo pendiente de la cuota seleccionada.');
          allocations = [{ installmentId: inst.id, amount }];
        } else if (sale.type === 'FINANCED') {
          const allocated = sale.payments.filter(p => p.status === 'CONFIRMED').reduce((sum, p) => p.allocations.reduce((s, a) => s.plus(a.amount), sum), money(0));
          const unpaidDownPayment = Prisma.Decimal.max(sale.downPayment.minus(collected.minus(allocated)), money(0));
          let left = Prisma.Decimal.max(amount.minus(unpaidDownPayment), money(0));
          for (const inst of sale.installments) {
            if (left.lte(0)) break;
            if (inst.status === 'CANCELED' || inst.status === 'PAID') continue;
            const instBalance = new Prisma.Decimal(inst.totalAmount).minus(inst.paidAmount);
            if (instBalance.lte(0)) continue;
            const take = Prisma.Decimal.min(left, instBalance);
            allocations.push({ installmentId: inst.id, amount: take });
            left = left.minus(take);
          }
          if (left.gt(0)) {
            const anyPending = sale.installments.some((i) => i.status !== 'PAID' && i.status !== 'CANCELED' && new Prisma.Decimal(i.totalAmount).minus(i.paidAmount).gt(0));
            if (anyPending) throw new BadRequestException('No se pudo imputar el pago completo a las cuotas pendientes.');
          }
        }
      } else {
        if (dto.installmentId) {
          const target = sale.installments.find(i => i.id === dto.installmentId);
          if (!target || target.status === 'CANCELED' || amount.gt(target.totalAmount.minus(target.paidAmount))) throw new BadRequestException('Cuota ajena o importe superior al saldo de la cuota.');
        }
        if (amount.gt(remaining.minus(pending))) {
          throw new BadRequestException('El importe del cheque supera el saldo pendiente considerando cheques ya registrados.');
        }
      }

      const payment = await this.createPaymentRecord(tx, {
        saleId,
        actorId,
        saleCurrency: sale.currency,
        input: dto,
        idempotencyKey: dto.idempotencyKey || null,
        allocations,
        label: 'Pago',
      });

      await this.audit.log({
        actorUserId: actorId,
        actorType: 'ADMIN_USER',
        action: 'PAYMENT_REGISTERED',
        entityType: 'Payment',
        entityId: payment.id,
        summary: `Pago ${payment.receiptNumber} registrado para venta ${sale.saleNumber}.`,
        after: { saleId, receiptNumber: payment.receiptNumber, amount: amount.toFixed(2), currency: sale.currency, method, status: payment.status, installmentId: dto.installmentId || null },
        ipAddress: ip,
        userAgent: ua,
      }, tx);

      return this.getByIdTx(tx, saleId);
    });
  }

  async confirmCollection(paymentId: string, dto: any, actorId: string, ip?: string | null, ua?: string | null) {
    const payment = await this.prisma.payment.findUnique({ where: { id: paymentId }, include: { check: true } });
    if (!payment?.check) throw new NotFoundException('Cheque no encontrado.');
    await this.finance.changeCheckStatus(payment.check.id, { status: 'CLEARED', settlementAccountId: dto.accountId, occurredAt: dto.collectedAt, idempotencyKey: dto.idempotencyKey }, actorId, ip, ua);
    return this.getById(payment.saleId);
  }

  async voidPayment(paymentId: string, dto: any, actorId: string, ip?: string | null, ua?: string | null) {
    return this.finance.execute(`payment.void:${paymentId}`, dto, actorId, async (tx) => {
      const payment = await tx.payment.findUnique({ where: { id: paymentId }, include: { allocations: true, check: true, sale: true } });
      if (!payment) throw new NotFoundException('Pago no encontrado.');
      if (payment.status === 'VOIDED') throw new BadRequestException('El pago ya se encuentra anulado.');
      await tx.$queryRaw`SELECT id FROM "Sale" WHERE id = ${payment.saleId}::uuid FOR UPDATE`;

      if (!payment.accountId) throw new BadRequestException('Conciliá el cobro histórico antes de revertirlo.');
      const entries = await tx.financialMovement.findMany({ where: { paymentId, reversalOfId: null, reversedBy: null } });
      const reconciliation = await tx.operationReconciliation.findUnique({ where: { sourceType_sourceId: { sourceType: 'PAYMENT', sourceId: paymentId } } });
      if (reconciliation?.resolution === 'LINKED' && reconciliation.movementId) entries.push(await tx.financialMovement.findUniqueOrThrow({ where: { id: reconciliation.movementId } }));
      if (reconciliation?.resolution === 'OPENING') await this.finance.post(tx, { accountId: payment.accountId, currency: payment.currency, direction: 'EXPENSE', type: 'REVERSAL', amount: payment.amount, occurredAt: new Date(), description: `Reversión cobro incluido en apertura ${payment.receiptNumber}`, sourceType: 'OPENING_PAYMENT_REVERSAL', sourceId: payment.id, paymentId: payment.id, createdById: actorId, notes: dto.reason, idempotencyKey: `opening-payment-reversal:${payment.id}` });
      if (payment.check?.accountId) await this.finance.reverseCheck(tx, payment.check.id, actorId, dto.reason);
      else await this.finance.reverseEntries(tx, entries, actorId, dto.reason);
      await this.finance.restorePayment(tx, paymentId, actorId, dto.reason);
      if (payment.check) {
        await tx.check.update({ where: { id: payment.check.id }, data: { status: 'CANCELED', voidedAt: new Date() } });
        await this.audit.log({ actorUserId: actorId, actorType: 'ADMIN_USER', action: 'CHECK_STATUS_CHANGED', entityType: 'Check', entityId: payment.check.id, summary: 'Cheque anulado junto con su cobro.', before: { status: payment.check.status }, after: { status: 'CANCELED', reason: dto.reason } }, tx);
      }

      await this.audit.log({
        actorUserId: actorId, actorType: 'ADMIN_USER', action: 'PAYMENT_VOIDED', entityType: 'Payment', entityId: paymentId,
        summary: `Pago ${payment.receiptNumber} anulado/revertido.`,
        before: { status: payment.status, amount: payment.amount.toFixed(2) },
        after: { status: 'VOIDED', reason: dto.reason?.trim() || null },
        ipAddress: ip, userAgent: ua,
      }, tx);

      return this.getByIdTx(tx, payment.saleId);
    });
  }
}
