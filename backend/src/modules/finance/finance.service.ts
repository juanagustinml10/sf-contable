import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { AccountType, Currency, MovementDirection, MovementType, Prisma } from '@prisma/client';
import { createHash, randomUUID } from 'crypto';
import { mkdir, readFile, writeFile, unlink } from 'fs/promises';
import path from 'path';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import * as Dto from './dto/finance.dto';
import { ReconcileDto, MotorcycleCostDto } from './dto/integration.dto';

const decimal = (value: Prisma.Decimal | string | number) => new Prisma.Decimal(value);
const number = (value: Prisma.Decimal | string | number) => Number(decimal(value).toFixed(2));
const date = (value: string) => {
  const result = new Date(value.length === 10 ? `${value}T00:00:00.000Z` : value);
  if (!Number.isFinite(result.getTime()) || (value.length === 10 && result.toISOString().slice(0, 10) !== value)) throw new BadRequestException('Fecha de calendario inválida.');
  return result;
};
const posted = { in: ['CONFIRMED', 'REVERSED'] as any[] };
const commercialTypes: MovementType[] = ['MANUAL_INCOME', 'MANUAL_EXPENSE', 'ACCOUNT_PAYABLE_PAYMENT', 'CHECK_SETTLEMENT', 'SALE_COLLECTION', 'SALE_DOWN_PAYMENT', 'INSTALLMENT_COLLECTION', 'MOTORCYCLE_PURCHASE', 'OPERATING_EXPENSE', 'CHECK_CLEARING_IN'];
// A cleared exchange check uses the same banking posting types as a commercial
// check, but its principal is still exchanged capital, never commercial revenue.
const commercialBase: Prisma.FinancialMovementWhereInput = {
  type: { in: commercialTypes }, exchangeId: null,
  OR: [{ checkId: null }, { check: { is: { exchangeId: null } } }],
};
const commercialScope: Prisma.FinancialMovementWhereInput = {
  OR: [commercialBase, { type: 'REVERSAL', reversalOf: { is: commercialBase } }],
};
const storage = () => path.resolve(process.env.FINANCIAL_PROOF_DIR || 'storage/finance');

function canonical(value: any): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') return `{${Object.keys(value).filter(k => value[k] !== undefined).sort().map(k => `${JSON.stringify(k)}:${canonical(value[k])}`).join(',')}}`;
  return JSON.stringify(value);
}

@Injectable()
export class FinanceService {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService) {}

  /** One transaction covers locks, validation, ledger, domain state, audit and replay result.
   * A transaction-scoped advisory lock serializes financial writes (including empty accounts).
   * This deliberately favors correctness over throughput for a single-agency installation.
   * Row locks remain in the posting primitive, reusable by future commercial integrations.
   */
  async execute<T>(operation: string, request: any, actorId: string, work: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    const key = request.idempotencyKey?.trim() || randomUUID();
    const hash = createHash('sha256').update(canonical({ ...request, idempotencyKey: undefined })).digest('hex');
    return this.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(864206::bigint)::text`;
      const previous = await tx.financialOperation.findUnique({ where: { key } });
      if (previous) {
        if (previous.actorId !== actorId || previous.operation !== operation || previous.requestHash !== hash) {
          throw new ConflictException('La clave de idempotencia ya fue utilizada para otra operación o datos distintos.');
        }
        return previous.result as T;
      }
      const result = await work(tx);
      const json = JSON.parse(JSON.stringify(result));
      await tx.financialOperation.create({ data: { key, actorId, operation, requestHash: hash, result: json } });
      return json as T;
    }, { maxWait: 30000, timeout: 30000 });
  }

  async log(tx: Prisma.TransactionClient, actorId: string, action: any, entityType: string, entityId: string, before?: any, after?: any, ip?: string | null, ua?: string | null) {
    return this.audit.log({ actorUserId: actorId, actorType: 'ADMIN_USER', action, entityType, entityId, summary: `${action}: ${entityType}`, before: before === undefined ? undefined : JSON.parse(JSON.stringify(before)), after: after === undefined ? undefined : JSON.parse(JSON.stringify(after)), ipAddress: ip, userAgent: ua }, tx);
  }

  async balance(tx: Prisma.TransactionClient, accountId: string, until?: Date, exclusive = false) {
    const rows = await tx.financialMovement.groupBy({ by: ['direction'], where: { accountId, status: posted, ...(until ? { occurredAt: exclusive ? { lt: until } : { lte: until } } : {}) }, _sum: { amount: true } });
    let result = decimal(0);
    for (const row of rows) result = row.direction === 'INCOME' ? result.plus(row._sum.amount || 0) : result.minus(row._sum.amount || 0);
    // Preserve pre-Etapa-6 accounts without manufacturing retrospective entries.
    const opening = await tx.financialMovement.findFirst({ where: { accountId, type: 'OPENING_BALANCE' } });
    if (!opening) {
      const account = await tx.financialAccount.findUniqueOrThrow({ where: { id: accountId } });
      if (!until || account.openingDate <= until) result = result.plus(account.openingBalance);
    }
    return result;
  }

  async account(tx: Prisma.TransactionClient, id: string, currency?: Currency) {
    await tx.$queryRaw`SELECT id FROM "FinancialAccount" WHERE id = ${id}::uuid FOR UPDATE`;
    const account = await tx.financialAccount.findUnique({ where: { id } });
    if (!account) throw new NotFoundException('Cuenta financiera no encontrada.');
    if (!account.isActive) throw new BadRequestException('La cuenta financiera está inactiva.');
    if (currency && account.currency !== currency) throw new BadRequestException('La moneda no coincide con la cuenta.');
    return account;
  }

  private async category(tx: Prisma.TransactionClient, id: string | undefined | null, kind: MovementDirection) {
    if (!id) return;
    const category = await tx.financialCategory.findUnique({ where: { id } });
    if (!category?.isActive || category.kind !== kind) throw new BadRequestException('Categoría inválida para este movimiento.');
  }

  /** Central posting primitive: no balance field is writable; the ledger is the source of truth. */
  async post(tx: Prisma.TransactionClient, input: {
    accountId: string; currency: Currency; direction: MovementDirection; type: MovementType;
    amount: Prisma.Decimal; occurredAt: Date; description: string; createdById: string;
    sourceType: string; sourceId?: string; idempotencyKey: string;
    categoryId?: string | null; transferId?: string; payableId?: string; checkId?: string;
    paymentId?: string; saleId?: string; motorcycleId?: string; exchangeId?: string;
    reversalOfId?: string; reference?: string | null; notes?: string | null; proofPath?: string | null; paymentMethod?: string;
  }) {
    const account = await this.account(tx, input.accountId, input.currency);
    if (input.amount.lt(0) || (input.amount.isZero() && input.type !== 'OPENING_BALANCE') || input.amount.gt('999999999999.99')) throw new BadRequestException('Importe financiero inválido.');
    const opening = await tx.systemSetting.findUnique({ where: { key: 'finance.opening' } });
    const cutoff = (opening?.value as any)?.openingDate;
    if (input.occurredAt < account.openingDate || (cutoff && input.occurredAt < date(cutoff))) throw new BadRequestException('La fecha es anterior a la apertura financiera. Conciliá los históricos sin volver a contabilizarlos.');
    if (input.occurredAt > new Date()) throw new BadRequestException('No se pueden confirmar movimientos futuros.');
    const closed = await tx.cashAudit.findFirst({ where: { accountId: account.id, status: 'CONFIRMED' }, orderBy: { auditedAt: 'desc' } });
    if (closed && input.occurredAt <= closed.auditedAt) throw new BadRequestException('El período de caja ya está cerrado. Registrá la corrección en el período actual.');
    const balance = await this.balance(tx, account.id);
    const next = input.direction === 'INCOME' ? balance.plus(input.amount) : balance.minus(input.amount);
    if (next.lt(0)) throw new BadRequestException('Saldo insuficiente. No se permiten saldos negativos; el descubierto bancario no está habilitado.');
    return tx.financialMovement.create({ data: { ...input, status: 'CONFIRMED', createdAt: new Date() } });
  }

  private serializeAccount(account: any, balance: Prisma.Decimal) {
    return { ...account, openingBalance: number(account.openingBalance), currentBalance: number(balance) };
  }

  async compatibleAccount(tx: Prisma.TransactionClient, id: string | undefined, currency: Currency, method: string) {
    if (!id) throw new BadRequestException('Seleccioná una cuenta financiera compatible.');
    const account = await this.account(tx, id, currency);
    const expected = method === 'CASH' ? 'CASH' : method === 'CHECK' ? 'CHECK_WALLET' : 'BANK';
    if (account.type !== expected) throw new BadRequestException('La cuenta no es compatible con el medio de pago.');
    return account;
  }

  async reverseEntries(tx: Prisma.TransactionClient, entries: any[], actor: string, reason: string) {
    if (!reason?.trim()) throw new BadRequestException('Indicá el motivo de reversión.');
    entries.sort((a, b) => a.type === 'CHECK_CUSTODY_IN' ? 1 : b.type === 'CHECK_CUSTODY_IN' ? -1 : a.direction === b.direction ? 0 : a.direction === 'INCOME' ? -1 : 1);
    for (const m of entries) {
      if (m.reversalOfId || await tx.financialMovement.findUnique({ where: { reversalOfId: m.id } })) continue;
      const reversal = await this.post(tx, { accountId: m.accountId, currency: m.currency, direction: m.direction === 'INCOME' ? 'EXPENSE' : 'INCOME', type: 'REVERSAL', amount: m.amount, occurredAt: new Date(), description: `Reversión: ${m.description}`, createdById: actor, sourceType: 'REVERSAL', sourceId: m.id, idempotencyKey: `reversal:${m.id}`, reversalOfId: m.id, notes: reason, paymentId: m.paymentId || undefined, checkId: m.checkId || undefined, payableId: m.payableId || undefined, saleId: m.saleId || undefined, motorcycleId: m.motorcycleId || undefined });
      await this.log(tx, actor, 'FINANCIAL_MOVEMENT_VOIDED', 'FinancialMovement', m.id, undefined, { reversalId: reversal.id, reason });
    }
  }

  async restorePayment(tx: Prisma.TransactionClient, paymentId: string, actor: string, reason: string) {
    const payment = await tx.payment.findUniqueOrThrow({ where: { id: paymentId }, include: { allocations: true } });
    if (payment.status === 'VOIDED') return;
    for (const allocation of payment.allocations) {
      const inst = await tx.saleInstallment.findUniqueOrThrow({ where: { id: allocation.installmentId } });
      const paidAmount = inst.paidAmount.minus(allocation.amount);
      if (paidAmount.lt(0)) throw new ConflictException('Imputaciones inconsistentes.');
      await tx.saleInstallment.update({ where: { id: inst.id }, data: { paidAmount, status: paidAmount.gt(0) ? 'PARTIALLY_PAID' : 'PENDING', paidAt: null } });
    }
    // Allocations are retained as the historical explanation of the reversed payment.
    await tx.payment.update({ where: { id: paymentId }, data: { status: 'VOIDED', voidedAt: new Date(), voidedById: actor, voidReason: reason } });
    await this.log(tx, actor, 'PAYMENT_VOIDED', 'Payment', paymentId, { status: payment.status }, { status: 'VOIDED', reason });
  }

  async reverseCheck(tx: Prisma.TransactionClient, checkId: string, actor: string, reason: string) {
    const check = await tx.check.findUniqueOrThrow({ where: { id: checkId } });
    const entries = await tx.financialMovement.findMany({ where: { checkId, reversalOfId: null, reversedBy: null } });
    const reconciliation = await tx.operationReconciliation.findUnique({ where: { sourceType_sourceId: { sourceType: 'CHECK', sourceId: checkId } } });
    if (reconciliation?.resolution === 'LINKED' && reconciliation.movementId) entries.push(await tx.financialMovement.findUniqueOrThrow({ where: { id: reconciliation.movementId } }));
    await this.reverseEntries(tx, entries, actor, reason);
    if (reconciliation?.resolution === 'OPENING') await this.post(tx, { accountId: reconciliation.accountId, currency: check.currency, direction: 'EXPENSE', type: 'CHECK_CUSTODY_OUT', amount: check.amount, occurredAt: new Date(), description: `Retiro cheque inicial ${check.number}`, sourceType: 'CHECK', sourceId: check.id, checkId, paymentId: check.paymentId || undefined, createdById: actor, notes: reason, idempotencyKey: `initial-check-withdraw:${checkId}` });
  }

  async listAccounts() {
    return this.prisma.$transaction(async tx => {
      const accounts = await tx.financialAccount.findMany({ orderBy: [{ isActive: 'desc' }, { name: 'asc' }] });
      const items = [] as any[];
      const sums: any = { ARS: { available: decimal(0), cash: decimal(0), bank: decimal(0), checks: decimal(0) }, USD: { available: decimal(0), cash: decimal(0), bank: decimal(0), checks: decimal(0) } };
      for (const a of accounts) {
        const balance = await this.balance(tx, a.id);
        items.push(this.serializeAccount(a, balance));
        if (!a.isActive) continue;
        const bucket = sums[a.currency];
        const kind = a.type === 'CASH' ? 'cash' : a.type === 'BANK' ? 'bank' : 'checks';
        bucket[kind] = bucket[kind].plus(balance);
        if (a.type === 'CASH' || a.type === 'BANK') bucket.available = bucket.available.plus(balance);
      }
      for (const currency of ['ARS', 'USD']) for (const key of Object.keys(sums[currency])) sums[currency][key] = number(sums[currency][key]);
      return { items, totals: sums };
    }, { isolationLevel: 'RepeatableRead', timeout: 30000 });
  }

  async reconciliation() {
    const [payments, checks, purchases, resolutions] = await Promise.all([
      this.prisma.payment.findMany({ where: { status: 'CONFIRMED', movements: { none: {} } }, select: { id: true, receiptNumber: true, amount: true, currency: true, paidAt: true } }),
      this.prisma.check.findMany({ where: { accountId: null, status: { in: ['PENDING', 'DEPOSITED'] } }, select: { id: true, number: true, amount: true, currency: true, dueDate: true } }),
      this.prisma.purchase.findMany({ where: { funding: null } }),
      this.prisma.operationReconciliation.findMany({ orderBy: { createdAt: 'desc' } }),
    ]);
    const pending = [...payments.map(p => ({ ...p, sourceType: 'PAYMENT' })), ...checks.map(c => ({ ...c, sourceType: 'CHECK' })), ...purchases.map(p => ({ ...p, sourceType: 'PURCHASE' }))].filter(p => !resolutions.some(r => r.sourceType === p.sourceType && r.sourceId === p.id));
    return { pending, resolutions, automaticBackfill: false };
  }

  async reconcile(dto: ReconcileDto, actor: string) {
    return this.execute('reconciliation', dto, actor, async tx => {
      if (!dto.reason.trim()) throw new BadRequestException('Indicá el fundamento administrativo.');
      if (await tx.operationReconciliation.findUnique({ where: { sourceType_sourceId: { sourceType: dto.sourceType, sourceId: dto.sourceId } } })) throw new ConflictException('Origen ya conciliado.');
      const source = dto.sourceType === 'PAYMENT' ? await tx.payment.findUnique({ where: { id: dto.sourceId } }) : dto.sourceType === 'CHECK' ? await tx.check.findUnique({ where: { id: dto.sourceId } }) : await tx.purchase.findUnique({ where: { id: dto.sourceId } });
      if (!source) throw new NotFoundException('Origen no encontrado.');
      const s = source as any;
      const currency: Currency = s.currency;
      const amount = dto.sourceType === 'PURCHASE' ? s.initialPaidAmount : s.amount;
      const account = await this.account(tx, dto.accountId, currency);
      if (dto.sourceType === 'CHECK' && (s.accountId || s.type !== 'RECEIVED' || !['PENDING', 'DEPOSITED'].includes(s.status) || account.type !== 'CHECK_WALLET')) throw new BadRequestException('Cheque o cartera no conciliables.');
      if (dto.sourceType === 'PAYMENT' && (s.status !== 'CONFIRMED' || s.accountId || await tx.financialMovement.findFirst({ where: { paymentId: s.id } }))) throw new BadRequestException('El pago ya está integrado o no está confirmado.');
      if (dto.sourceType === 'PAYMENT') await this.compatibleAccount(tx, account.id, currency, s.method === 'CHECK' ? 'BANK_TRANSFER' : s.method);
      if (dto.sourceType === 'PURCHASE' && s.funding) throw new BadRequestException('La compra ya está integrada.');
      if (dto.sourceType === 'PURCHASE' && !['CASH', 'BANK'].includes(account.type)) throw new BadRequestException('La compra histórica requiere cuenta de efectivo o banco, no una cartera de cheques.');
      let movementId = dto.movementId;
      if (dto.resolution !== 'OPENING' && (!amount || decimal(amount).lte(0))) throw new BadRequestException('No hay importe efectivamente pagado documentado; no se puede fabricar un movimiento.');
      const direction = dto.sourceType === 'PURCHASE' ? 'EXPENSE' : 'INCOME';
      if (dto.resolution === 'LINKED') {
        const m = movementId ? await tx.financialMovement.findUnique({ where: { id: movementId }, include: { reversedBy: true } }) : null;
        if (!m || m.accountId !== account.id || m.currency !== currency || !m.amount.equals(amount) || m.direction !== direction || m.reversalOfId || m.reversedBy || m.status !== 'CONFIRMED' || m.type === 'OPENING_BALANCE' || m.paymentId || m.payableId || m.transferId || m.checkId) throw new BadRequestException('El movimiento no es compatible o ya tiene otro origen.');
        if (await tx.operationReconciliation.findUnique({ where: { movementId: m.id } }) || await tx.motorcycleCost.findUnique({ where: { movementId: m.id } })) throw new ConflictException('Movimiento ya asignado.');
      } else if (dto.resolution === 'POSTED') {
        if (!dto.occurredAt) throw new BadRequestException('Indicá fecha contable confirmada.');
        const movement = await this.post(tx, { accountId: account.id, currency, amount: decimal(amount), direction, type: dto.sourceType === 'CHECK' ? 'CHECK_CUSTODY_IN' : dto.sourceType === 'PURCHASE' ? 'MOTORCYCLE_PURCHASE' : 'SALE_COLLECTION', occurredAt: date(dto.occurredAt), description: `Conciliación ${dto.sourceType}: ${dto.reason}`, createdById: actor, sourceType: dto.sourceType, sourceId: s.id, paymentId: dto.sourceType === 'PAYMENT' ? s.id : undefined, checkId: dto.sourceType === 'CHECK' ? s.id : undefined, idempotencyKey: `reconcile:${dto.sourceType}:${s.id}` });
        movementId = movement.id;
      } else {
        if (movementId) throw new BadRequestException('Apertura no vincula otro movimiento.');
        const sourceDate = s.paidAt || s.purchaseDate || s.createdAt;
        if (sourceDate > account.openingDate) throw new BadRequestException('La operación es posterior a la apertura de la cuenta.');
        if (dto.sourceType === 'CHECK') {
          const assigned = await tx.operationReconciliation.findMany({ where: { sourceType: 'CHECK', resolution: 'OPENING', accountId: account.id } });
          const allocated = await tx.check.aggregate({ where: { id: { in: assigned.map(r => r.sourceId) } }, _sum: { amount: true } });
          if (decimal(allocated._sum.amount || 0).plus(amount).gt(account.openingBalance) || (await this.balance(tx, account.id)).lt(amount)) throw new BadRequestException('La cartera inicial no contiene saldo sin asignar suficiente.');
        }
      }
      if (dto.sourceType === 'PAYMENT') await tx.payment.update({ where: { id: s.id }, data: { accountId: account.id } });
      if (dto.sourceType === 'CHECK') {
        await tx.check.update({ where: { id: s.id }, data: { accountId: account.id } });
        if (s.paymentId) await tx.payment.update({ where: { id: s.paymentId }, data: { accountId: account.id } });
      }
      const result = await tx.operationReconciliation.create({ data: { sourceType: dto.sourceType, sourceId: s.id, resolution: dto.resolution, accountId: account.id, movementId, reason: dto.reason.trim(), actorId: actor } });
      await this.log(tx, actor, 'FINANCIAL_MOVEMENT_CREATED', 'OperationReconciliation', result.id, undefined, result);
      return result;
    });
  }

  async motorcycleCost(dto: MotorcycleCostDto, actor: string) {
    return this.execute('motorcycle.cost', dto, actor, async tx => {
      if (!await tx.motorcycle.findUnique({ where: { id: dto.motorcycleId } })) throw new NotFoundException('Moto no encontrada.');
      let movementId = dto.movementId;
      if (movementId && dto.accountId) throw new BadRequestException('Vinculá un movimiento o registrá un egreso, no ambos.');
      if (movementId) {
        const m = await tx.financialMovement.findUnique({ where: { id: movementId }, include: { reversedBy: true } });
        if (!m || m.direction !== 'EXPENSE' || m.currency !== dto.currency || !m.amount.equals(dto.amount) || m.reversalOfId || m.reversedBy || m.payableId || m.paymentId || m.transferId || m.checkId || !['MANUAL_EXPENSE', 'OPERATING_EXPENSE'].includes(m.type)) throw new BadRequestException('Movimiento no compatible con un costo directo.');
        if (await tx.motorcycleCost.findUnique({ where: { movementId } }) || await tx.operationReconciliation.findUnique({ where: { movementId } })) throw new ConflictException('Movimiento ya vinculado.');
      } else if (dto.accountId) {
        const account = await this.compatibleAccount(tx, dto.accountId, dto.currency, dto.paymentMethod || 'CASH');
        const m = await this.post(tx, { accountId: account.id, currency: dto.currency, direction: 'EXPENSE', type: 'OPERATING_EXPENSE', amount: decimal(dto.amount), occurredAt: date(dto.occurredAt), description: dto.description, createdById: actor, motorcycleId: dto.motorcycleId, sourceType: 'MOTORCYCLE_COST', sourceId: dto.motorcycleId, idempotencyKey: `cost:${dto.idempotencyKey}` });
        movementId = m.id;
      }
      const result = await tx.motorcycleCost.create({ data: { motorcycleId: dto.motorcycleId, description: dto.description.trim(), amount: decimal(dto.amount), currency: dto.currency, occurredAt: date(dto.occurredAt), movementId, actorId: actor } });
      await this.log(tx, actor, 'MOTORCYCLE_UPDATED', 'Motorcycle', dto.motorcycleId, undefined, { cost: result });
      return result;
    });
  }

  async unitCosts(tx: Prisma.TransactionClient, motorcycleId: string, currency: Currency) {
    const costs = await tx.motorcycleCost.findMany({ where: { motorcycleId }, orderBy: { occurredAt: 'asc' } });
    const reversed = await tx.financialMovement.findMany({ where: { reversalOfId: { in: costs.flatMap(c => c.movementId ? [c.movementId] : []) } }, select: { reversalOfId: true } });
    const active = costs.filter(c => !reversed.some(r => r.reversalOfId === c.movementId));
    return { items: costs.map(c => ({ ...c, amount: number(c.amount), reversed: !active.includes(c) })), comparable: active.every(c => c.currency === currency), total: active.filter(c => c.currency === currency).reduce((sum, c) => sum.plus(c.amount), decimal(0)) };
  }

  async createAccount(dto: Dto.CreateAccountDto, actor: string, ip?: string | null, ua?: string | null) {
    return this.execute('account.create', dto, actor, async tx => {
      if (!dto.name.trim()) throw new BadRequestException('Indicá el nombre de la cuenta.');
      const amount = decimal(dto.openingBalance);
      const account = await tx.financialAccount.create({ data: { name: dto.name.trim(), type: dto.type, currency: dto.currency, bankName: dto.bankName?.trim(), openingBalance: amount, openingDate: date(dto.openingDate), notes: dto.notes } });
      await this.post(tx, { accountId: account.id, type: 'OPENING_BALANCE', direction: 'INCOME', amount, currency: dto.currency, occurredAt: date(dto.openingDate), description: `Apertura: ${account.name}`, idempotencyKey: `opening:${account.id}`, sourceType: 'OPENING', sourceId: account.id, createdById: actor });
      await this.log(tx, actor, 'FINANCIAL_ACCOUNT_CREATED', 'FinancialAccount', account.id, undefined, account, ip, ua);
      return this.serializeAccount(account, amount);
    });
  }

  async updateAccount(id: string, dto: Dto.UpdateAccountDto, actor: string, ip?: string | null, ua?: string | null) {
    return this.execute(`account.update:${id}`, dto, actor, async tx => {
      const before = await tx.financialAccount.findUnique({ where: { id } });
      if (!before) throw new NotFoundException('Cuenta no encontrada.');
      if (dto.name !== undefined && !dto.name.trim()) throw new BadRequestException('Nombre requerido.');
      if (dto.isActive === false && !(await this.balance(tx, id)).isZero()) throw new BadRequestException('Transferí o conciliá el saldo antes de desactivar la cuenta.');
      if (dto.isActive === false && (await tx.cashAudit.findFirst({ where: { accountId: id, status: 'OPEN' } }) || await tx.check.findFirst({ where: { accountId: id, status: { in: ['PENDING', 'DEPOSITED', 'DELIVERED'] } } }))) throw new BadRequestException('Hay un arqueo abierto o cheques pendientes vinculados a la cuenta.');
      const after = await tx.financialAccount.update({ where: { id }, data: dto });
      await this.log(tx, actor, 'FINANCIAL_ACCOUNT_UPDATED', 'FinancialAccount', id, before, after, ip, ua);
      return this.serializeAccount(after, await this.balance(tx, id));
    });
  }

  async listCategories() { return { items: await this.prisma.financialCategory.findMany({ orderBy: [{ kind: 'asc' }, { name: 'asc' }] }) }; }
  async createCategory(dto: Dto.CreateCategoryDto, actor: string) {
    return this.execute('category.create', dto, actor, async tx => {
      if (!dto.name.trim()) throw new BadRequestException('Nombre requerido.');
      if (await tx.financialCategory.findUnique({ where: { name_kind: { name: dto.name.trim(), kind: dto.kind } } })) throw new ConflictException('La categoría ya existe.');
      const result = await tx.financialCategory.create({ data: { name: dto.name.trim(), kind: dto.kind } });
      await this.log(tx, actor, 'FINANCIAL_CATEGORY_CREATED', 'FinancialCategory', result.id, undefined, result);
      return result;
    });
  }
  async updateCategory(id: string, dto: Dto.UpdateCategoryDto, actor: string) {
    return this.execute(`category.update:${id}`, dto, actor, async tx => {
      const before = await tx.financialCategory.findUnique({ where: { id } });
      if (!before) throw new NotFoundException('Categoría no encontrada.');
      if (dto.name !== undefined && !dto.name.trim()) throw new BadRequestException('Nombre requerido.');
      if (dto.name && await tx.financialCategory.findFirst({ where: { id: { not: id }, name: dto.name.trim(), kind: before.kind } })) throw new ConflictException('La categoría ya existe.');
      const after = await tx.financialCategory.update({ where: { id }, data: dto });
      await this.log(tx, actor, 'FINANCIAL_CATEGORY_UPDATED', 'FinancialCategory', id, before, after);
      return after;
    });
  }

  async listMovements(query: Dto.ListMovementsQueryDto) {
    const where: Prisma.FinancialMovementWhereInput = {};
    for (const key of ['type', 'direction', 'accountId', 'payableId', 'categoryId', 'currency'] as const) if (query[key]) (where as any)[key] = query[key];
    if (query.dateFrom || query.dateTo) {
      const end = query.dateTo ? date(query.dateTo) : undefined;
      if (end) end.setUTCHours(23, 59, 59, 999);
      if (end && query.dateFrom && date(query.dateFrom) > end) throw new BadRequestException('Período inválido.');
      where.occurredAt = { gte: query.dateFrom ? date(query.dateFrom) : undefined, lte: end };
    }
    if (query.q?.trim()) where.OR = ['description', 'reference', 'notes'].map(key => ({ [key]: { contains: query.q!.trim(), mode: 'insensitive' } }));
    const page = query.page || 1, limit = Math.min(query.limit || 20, 100);
    const [total, items] = await this.prisma.$transaction([
      this.prisma.financialMovement.count({ where }),
      this.prisma.financialMovement.findMany({ where, include: { account: { select: { id: true, name: true, currency: true } }, category: true, createdBy: { select: { id: true, name: true } }, reversedBy: { select: { id: true } } }, orderBy: [{ occurredAt: 'desc' }, { createdAt: 'desc' }], take: limit, skip: (page - 1) * limit }),
    ]);
    return { items: items.map(({ proofPath, ...m }) => ({ ...m, status: m.reversedBy ? 'REVERSED' : m.status, amount: number(m.amount), hasProof: !!proofPath, proofUrl: proofPath ? `/api/finance/movements/${m.id}/proof` : null })), total, page, limit, totalPages: Math.max(1, Math.ceil(total / limit)) };
  }

  async createManualMovement(dto: Dto.CreateManualMovementDto, actor: string, ip?: string | null, ua?: string | null) {
    return this.execute('movement.manual', dto, actor, async tx => {
      if (!dto.idempotencyKey?.trim()) throw new BadRequestException('Se requiere clave de idempotencia.');
      if (!dto.concept.trim()) throw new BadRequestException('Concepto requerido.');
      const account = await this.account(tx, dto.accountId, dto.currency);
      if (!['CASH', 'BANK'].includes(account.type)) throw new BadRequestException('Usá Gestión de cheques para modificar una cartera.');
      const categoryId = dto.categoryId || (await tx.financialCategory.findFirst({ where: { name: dto.direction === 'INCOME' ? 'Otros ingresos' : 'Otros gastos', kind: dto.direction, isActive: true } }))?.id;
      if (!categoryId) throw new BadRequestException('Seleccioná una categoría activa.');
      await this.category(tx, categoryId, dto.direction);
      const proofPath = dto.proofData ? await this.saveFile(dto.proofData) : undefined;
      try {
        const result = await this.post(tx, { accountId: dto.accountId, currency: dto.currency, direction: dto.direction, type: dto.direction === 'INCOME' ? 'MANUAL_INCOME' : 'MANUAL_EXPENSE', amount: decimal(dto.amount), occurredAt: date(dto.occurredAt), description: dto.concept.trim(), createdById: actor, sourceType: 'MANUAL', idempotencyKey: `manual:${dto.idempotencyKey}`, categoryId, reference: dto.reference, notes: dto.notes, paymentMethod: dto.paymentMethod?.trim() || (account.type === 'CASH' ? 'Efectivo' : 'Transferencia bancaria'), proofPath });
        await this.log(tx, actor, 'FINANCIAL_MOVEMENT_CREATED', 'FinancialMovement', result.id, undefined, { ...result, proofPath: undefined }, ip, ua);
        return { ...result, proofPath: undefined };
      } catch (error) { if (proofPath) await unlink(path.join(storage(), proofPath)).catch(() => {}); throw error; }
    });
  }

  async createTransfer(dto: Dto.CreateTransferDto, actor: string, ip?: string | null, ua?: string | null) {
    return this.execute('transfer.create', dto, actor, async tx => {
      if (!dto.idempotencyKey?.trim()) throw new BadRequestException('Se requiere clave de idempotencia.');
      if (dto.fromAccountId === dto.toAccountId) throw new BadRequestException('Seleccioná cuentas distintas.');
      const from = await this.account(tx, dto.fromAccountId, dto.currency), to = await this.account(tx, dto.toAccountId, dto.currency);
      if (![from, to].every(a => ['CASH', 'BANK'].includes(a.type))) throw new BadRequestException('Las carteras solo se trasladan gestionando sus cheques.');
      const { idempotencyKey, ...fields } = dto;
      const transfer = await tx.financialTransfer.create({ data: { ...fields, occurredAt: date(dto.occurredAt), amount: decimal(dto.amount), createdById: actor, idempotencyKey: `transfer:${idempotencyKey}` } });
      const shared = { amount: decimal(dto.amount), currency: dto.currency, occurredAt: date(dto.occurredAt), createdById: actor, sourceType: 'TRANSFER', sourceId: transfer.id, transferId: transfer.id, notes: dto.notes, reference: dto.reference };
      const out = await this.post(tx, { ...shared, accountId: from.id, direction: 'EXPENSE', type: 'INTERNAL_TRANSFER_OUT', description: `Transferencia a ${to.name}`, idempotencyKey: `transfer:${transfer.id}:out` });
      const incoming = await this.post(tx, { ...shared, accountId: to.id, direction: 'INCOME', type: 'INTERNAL_TRANSFER_IN', description: `Transferencia desde ${from.name}`, idempotencyKey: `transfer:${transfer.id}:in` });
      await this.log(tx, actor, 'FINANCIAL_TRANSFER_CREATED', 'FinancialTransfer', transfer.id, undefined, transfer, ip, ua);
      return { ...transfer, outMovementId: out.id, inMovementId: incoming.id };
    });
  }

  async voidMovement(id: string, dto: Dto.VoidMovementDto, actor: string, ip?: string | null, ua?: string | null) {
    return this.execute(`movement.reverse:${id}`, dto, actor, async tx => {
      if (!dto.reason.trim()) throw new BadRequestException('Motivo requerido.');
      const original = await tx.financialMovement.findUnique({ where: { id }, include: { reversedBy: true } });
       if (!original) throw new NotFoundException('Movimiento no encontrado.');
       if (original.exchangeId || (original.checkId && await tx.check.findFirst({ where: { id: original.checkId, exchangeId: { not: null } } }))) throw new BadRequestException('Revertí la operación desde Cambio de monedas para conservar ambas liquidaciones y la comisión.');
      if (original.paymentId) throw new BadRequestException('Revertí el cobro desde Ventas para restablecer también la deuda.');
      if (await tx.operationReconciliation.findUnique({ where: { movementId: id } })) throw new BadRequestException('Movimiento conciliado: revertí la operación de origen.');
      if (original.payableId && !await tx.user.findFirst({ where: { id: actor, role: { permissions: { some: { permission: { code: 'finance.payables.write' } } } } } })) throw new ForbiddenException('Se requiere permiso para revertir pagos de obligaciones.');
      if (original.reversedBy) return { reversed: id, reversalId: original.reversedBy.id };
      if (original.reversalOfId || original.type === 'OPENING_BALANCE' || original.status !== 'CONFIRMED') throw new BadRequestException('No se puede revertir este movimiento.');
      // Custody removal/arrival is a check lifecycle event, not an independently reversible expense.
      if (original.checkId && !['CHECK_CLEARING_IN', 'CHECK_CLEARING_OUT', 'CHECK_SETTLEMENT'].includes(original.type)) throw new BadRequestException('Gestioná el estado del cheque para retirarlo de cartera.');
      const movements = original.transferId
        ? await tx.financialMovement.findMany({ where: { transferId: original.transferId, reversalOfId: null } })
        : original.checkId
          ? await tx.financialMovement.findMany({ where: { checkId: original.checkId, type: { in: ['CHECK_CLEARING_IN', 'CHECK_CLEARING_OUT', 'CHECK_SETTLEMENT'] }, reversalOfId: null, reversedBy: null } })
          : [original];
      // Debit reversals first to prevent a transient credit masking insufficient funds.
      movements.sort((a, b) => a.direction === b.direction ? 0 : a.direction === 'INCOME' ? -1 : 1);
      const reversals = [] as string[];
      for (const m of movements) {
        if (await tx.financialMovement.findUnique({ where: { reversalOfId: m.id } })) throw new ConflictException('Operación ya revertida.');
        const reversal = await this.post(tx, { accountId: m.accountId, currency: m.currency, direction: m.direction === 'INCOME' ? 'EXPENSE' : 'INCOME', type: 'REVERSAL', amount: m.amount, occurredAt: new Date(), description: `Reversión: ${m.description}`, createdById: actor, sourceType: 'REVERSAL', sourceId: m.id, idempotencyKey: `reversal:${m.id}`, reversalOfId: m.id, notes: dto.reason, categoryId: m.categoryId, checkId: m.checkId || undefined, payableId: m.payableId || undefined, transferId: m.transferId || undefined });
        reversals.push(reversal.id);
        if (m.payableId) {
          const p = await tx.accountPayable.findUniqueOrThrow({ where: { id: m.payableId } });
          const paidAmount = p.paidAmount.minus(m.amount);
          await tx.accountPayable.update({ where: { id: p.id }, data: { paidAmount, status: paidAmount.gt(0) ? 'PARTIALLY_PAID' : 'PENDING' } });
        }
        await this.log(tx, actor, 'FINANCIAL_MOVEMENT_VOIDED', 'FinancialMovement', m.id, m, { reversalId: reversal.id, reason: dto.reason }, ip, ua);
      }
      if (original.checkId) {
        const before = await tx.check.findUniqueOrThrow({ where: { id: original.checkId } });
        await tx.check.update({ where: { id: before.id }, data: { status: 'PENDING', settlementAccountId: null, clearedAt: null } });
        await this.log(tx, actor, 'CHECK_STATUS_CHANGED', 'Check', before.id, { status: before.status }, { status: 'PENDING', reason: dto.reason }, ip, ua);
      }
      return { reversed: id, reversalId: reversals[0], reversalIds: reversals };
    });
  }

  private payableStatus(p: { totalAmount: Prisma.Decimal; paidAmount: Prisma.Decimal; dueDate: Date | null; status: string }) {
    if (p.status === 'CANCELED') return 'CANCELED';
    if (p.paidAmount.gte(p.totalAmount)) return 'PAID';
    const today = new Date(); today.setUTCHours(0, 0, 0, 0);
    if (p.dueDate && p.dueDate < today) return 'OVERDUE';
    return p.paidAmount.gt(0) ? 'PARTIALLY_PAID' : 'PENDING';
  }
  async listPayables(query: Dto.ListPayablesQueryDto) {
    const where: Prisma.AccountPayableWhereInput = { currency: query.currency, dueDate: query.dueBefore ? { lte: date(query.dueBefore) } : undefined };
    if (query.q) where.OR = [{ creditorName: { contains: query.q, mode: 'insensitive' } }, { description: { contains: query.q, mode: 'insensitive' } }];
    // Status is evaluated at read time: midnight cannot leave stale OVERDUE filters.
    const rows = await this.prisma.accountPayable.findMany({ where, include: { supplier: { select: { id: true, name: true, phone: true } } }, orderBy: [{ dueDate: 'asc' }, { createdAt: 'desc' }] });
    const filtered = rows.map(p => ({ ...p, totalAmount: number(p.totalAmount), paidAmount: number(p.paidAmount), balance: number(p.totalAmount.minus(p.paidAmount)), status: this.payableStatus(p) })).filter(p => !query.status || query.status === 'ALL' || p.status === query.status);
    const page = query.page || 1, limit = Math.min(query.limit || 20, 100);
    return { items: filtered.slice((page - 1) * limit, page * limit), total: filtered.length, page, totalPages: Math.max(1, Math.ceil(filtered.length / limit)) };
  }
  async createPayable(dto: Dto.CreatePayableDto, actor: string, ip?: string | null, ua?: string | null) {
    return this.execute('payable.create', dto, actor, async tx => {
      if (decimal(dto.totalAmount).lte(0) || !dto.creditorName.trim() || !dto.description.trim()) throw new BadRequestException('Completá acreedor, concepto e importe positivo.');
      if (dto.dueDate && date(dto.dueDate) < date(dto.issueDate)) throw new BadRequestException('El vencimiento no puede ser anterior a la generación.');
      if (dto.supplierId && !await tx.supplier.findUnique({ where: { id: dto.supplierId } })) throw new BadRequestException('Proveedor inválido.');
      const { idempotencyKey, ...fields } = dto;
      const p = await tx.accountPayable.create({ data: { ...fields, totalAmount: decimal(dto.totalAmount), issueDate: date(dto.issueDate), dueDate: dto.dueDate ? date(dto.dueDate) : null, createdById: actor } });
      await this.log(tx, actor, 'ACCOUNT_PAYABLE_CREATED', 'AccountPayable', p.id, undefined, p, ip, ua);
      return { ...p, totalAmount: number(p.totalAmount), paidAmount: 0, balance: number(p.totalAmount) };
    });
  }
  async updatePayable(id: string, dto: Dto.UpdatePayableDto, actor: string, ip?: string | null, ua?: string | null) {
    return this.execute(`payable.update:${id}`, dto, actor, async tx => {
      const before = await tx.accountPayable.findUnique({ where: { id } });
      if (!before) throw new NotFoundException('Deuda no encontrada.');
      if (['PAID', 'CANCELED'].includes(before.status)) throw new BadRequestException('La deuda ya está cerrada.');
      if ((dto.creditorName !== undefined && !dto.creditorName.trim()) || (dto.description !== undefined && !dto.description.trim())) throw new BadRequestException('Acreedor y concepto requeridos.');
      if (dto.dueDate && date(dto.dueDate) < before.issueDate) throw new BadRequestException('Vencimiento inválido.');
      const after = await tx.accountPayable.update({ where: { id }, data: { ...dto, dueDate: dto.dueDate ? date(dto.dueDate) : undefined } });
      await this.log(tx, actor, 'ACCOUNT_PAYABLE_UPDATED', 'AccountPayable', id, before, after, ip, ua);
      return after;
    });
  }
  async payPayable(id: string, dto: Dto.PayPayableDto, actor: string, ip?: string | null, ua?: string | null) {
    return this.execute(`payable.pay:${id}`, dto, actor, async tx => {
      if (!dto.idempotencyKey?.trim()) throw new BadRequestException('Se requiere clave de idempotencia.');
      await tx.$queryRaw`SELECT id FROM "AccountPayable" WHERE id = ${id}::uuid FOR UPDATE`;
      const p = await tx.accountPayable.findUnique({ where: { id } });
      if (!p) throw new NotFoundException('Deuda no encontrada.');
      const amount = decimal(dto.amount);
      if (p.status === 'CANCELED' || amount.lte(0) || amount.gt(p.totalAmount.minus(p.paidAmount))) throw new BadRequestException('El pago supera el saldo pendiente o la deuda está cancelada.');
      const reserved = await tx.check.aggregate({ where: { payableId: id, status: { in: ['PENDING', 'DELIVERED'] } }, _sum: { amount: true } });
      if (amount.gt(p.totalAmount.minus(p.paidAmount).minus(reserved._sum.amount || 0))) throw new BadRequestException('Hay cheques emitidos que comprometen este saldo.');
      if (date(dto.paidAt) < p.issueDate) throw new BadRequestException('El pago es anterior a la deuda.');
      const account = await this.account(tx, dto.accountId, p.currency);
      if (!['CASH', 'BANK'].includes(account.type)) throw new BadRequestException('Seleccioná efectivo o banco.');
      const movement = await this.post(tx, { accountId: dto.accountId, currency: p.currency, direction: 'EXPENSE', type: 'ACCOUNT_PAYABLE_PAYMENT', amount, occurredAt: date(dto.paidAt), description: `Pago deuda: ${p.description}`, createdById: actor, sourceType: 'PAYABLE', sourceId: id, payableId: id, idempotencyKey: `payable:${dto.idempotencyKey}`, notes: dto.notes, reference: dto.reference });
      const paidAmount = p.paidAmount.plus(amount);
      const status = paidAmount.gte(p.totalAmount) ? 'PAID' : 'PARTIALLY_PAID';
      await tx.accountPayable.update({ where: { id }, data: { paidAmount, status } });
      await this.log(tx, actor, 'ACCOUNT_PAYABLE_PAYMENT_REGISTERED', 'AccountPayable', id, p, { paidAmount: paidAmount.toFixed(2), movementId: movement.id }, ip, ua);
      return { ok: true, movementId: movement.id, payableStatus: status, balance: number(p.totalAmount.minus(paidAmount)) };
    });
  }

  async listChecks() {
    const rows = await this.prisma.check.findMany({ include: { exchangeLeg: { select: { accountId: true } }, account: { select: { id: true, name: true } }, settlementAccount: { select: { id: true, name: true } }, payment: { select: { id: true, receiptNumber: true, status: true, saleId: true, sale: { select: { saleNumber: true, client: { select: { firstName: true, lastName: true } } } } } } }, orderBy: { dueDate: 'asc' } });
    const history = await this.prisma.auditLog.findMany({ where: { entityType: 'Check', entityId: { in: rows.map(c => c.id) } }, orderBy: { createdAt: 'asc' } });
    return { items: rows.map(({ photoPath, ...c }) => ({ ...c, amount: number(c.amount), financiallyManaged: !!c.accountId, hasPhoto: !!photoPath, photoUrl: photoPath ? `/api/finance/checks/${c.id}/photo` : null, history: history.filter(h => h.entityId === c.id).map(h => ({ id: h.id, action: h.action, before: h.before, after: h.after, createdAt: h.createdAt, actorUserId: h.actorUserId })) })) };
  }
  async createCheck(dto: Dto.CreateCheckDto, actor: string, ip?: string | null, ua?: string | null) {
    return this.execute('check.create', dto, actor, async tx => this.createCheckInTx(tx, dto, actor, ip, ua));
  }

  /** Shared check creation used by both the manual check module and currency-exchange legs. */
  async createCheckInTx(tx: Prisma.TransactionClient, dto: Dto.CreateCheckDto, actor: string, ip?: string | null, ua?: string | null, exchangeId?: string) {
    if (!dto.accountId) throw new BadRequestException('Seleccioná la cartera o banco emisor.');
    const account = await this.account(tx, dto.accountId, dto.currency);
    if (account.type !== (dto.type === 'RECEIVED' ? 'CHECK_WALLET' : 'BANK')) throw new BadRequestException('Tipo de cuenta inválido para el cheque.');
    if (!dto.number.trim() || decimal(dto.amount).lte(0)) throw new BadRequestException('Número e importe positivo requeridos.');
    if (dto.issueDate && date(dto.issueDate) > date(dto.dueDate)) throw new BadRequestException('Vencimiento anterior a emisión.');
    if (await tx.check.findFirst({ where: { number: dto.number.trim(), bankName: dto.bankName || null, type: dto.type, currency: dto.currency, status: { not: 'CANCELED' } } })) throw new ConflictException('Ya existe ese cheque.');
    if (dto.payableId) {
      if (dto.type !== 'ISSUED') throw new BadRequestException('Solo cheques emitidos pueden pagar obligaciones.');
      const p = await tx.accountPayable.findUnique({ where: { id: dto.payableId } });
      const reserved = await tx.check.aggregate({ where: { payableId: dto.payableId, status: { in: ['PENDING', 'DELIVERED'] } }, _sum: { amount: true } });
      if (!p || p.currency !== dto.currency || p.status === 'CANCELED' || decimal(dto.amount).gt(p.totalAmount.minus(p.paidAmount).minus(reserved._sum.amount || 0))) throw new BadRequestException('Cheque incompatible con el saldo de la obligación.');
      if (!await tx.user.findFirst({ where: { id: actor, role: { permissions: { some: { permission: { code: 'finance.payables.write' } } } } } })) throw new ForbiddenException('Se requiere permiso de pagos de obligaciones.');
    }
    const photoPath = dto.photoData ? await this.saveFile(dto.photoData, true) : undefined;
    const { idempotencyKey, photoData, ...fields } = dto;
    try {
      const check = await tx.check.create({ data: { ...fields, exchangeId, number: dto.number.trim(), amount: decimal(dto.amount), issueDate: dto.issueDate ? date(dto.issueDate) : null, dueDate: date(dto.dueDate), photoPath } });
      if (dto.type === 'RECEIVED') await this.post(tx, { accountId: account.id, currency: dto.currency, direction: 'INCOME', type: 'CHECK_CUSTODY_IN', amount: check.amount, occurredAt: new Date(), description: `Cartera: cheque ${check.number}`, checkId: check.id, createdById: actor, sourceType: 'CHECK', sourceId: check.id, idempotencyKey: `check-custody:${check.id}` });
      await this.log(tx, actor, 'CHECK_CREATED', 'Check', check.id, undefined, { ...check, photoPath: undefined }, ip, ua);
      return { ...check, photoPath: undefined, amount: number(check.amount) };
    } catch (error) { if (photoPath) await unlink(path.join(storage(), photoPath)).catch(() => {}); throw error; }
  }

  async cancelCheckInTx(tx: Prisma.TransactionClient, id: string, actor: string, reason: string, ip?: string | null, ua?: string | null) {
    const check = await tx.check.findUnique({ where: { id } });
    if (!check || !check.accountId) throw new NotFoundException('Cheque financiero no encontrado.');
    if (['PENDING', 'DEPOSITED'].includes(check.status)) return this.applyCheckStatus(tx, id, { status: 'CANCELED', reason }, actor, ip, ua);
    return check;
  }

  async changeCheckStatus(id: string, dto: Dto.CheckStatusDto, actor: string, ip?: string | null, ua?: string | null) {
    return this.execute(`check.status:${id}`, dto, actor, async tx => {
      const result = await this.applyCheckStatus(tx, id, dto, actor, ip, ua);
      await this.syncExchangeAfterCheck(tx, id, result.status, actor, dto.reason || '');
      return result;
    });
  }

  private async applyCheckStatus(tx: Prisma.TransactionClient, id: string, dto: Dto.CheckStatusDto, actor: string, ip?: string | null, ua?: string | null): Promise<any> {
      const check = await tx.check.findUnique({ where: { id } });
      if (!check) throw new NotFoundException('Cheque no encontrado.');
      if (check.paymentId && !await tx.user.findFirst({ where: { id: actor, role: { permissions: { some: { permission: { code: 'sales.write' } } } } } })) throw new ForbiddenException('Se requiere permiso para modificar cobranzas.');
      if (check.payableId && !await tx.user.findFirst({ where: { id: actor, role: { permissions: { some: { permission: { code: 'finance.payables.write' } } } } } })) throw new ForbiddenException('Se requiere permiso para modificar obligaciones.');
      if (check.paymentId && !check.accountId) throw new BadRequestException('Cheque histórico: requiere conciliación administrativa antes de operar.');
      if (!check.accountId) throw new BadRequestException('Cheque histórico no conciliado financieramente.');
       if (check.exchangeId && dto.status === 'DELIVERED') throw new BadRequestException('Un cheque vinculado a una operación cambiaria no puede endosarse ni entregarse a terceros.');
       if (check.exchangeId && !await tx.user.findFirst({ where: { id: actor, role: { permissions: { some: { permission: { code: 'finance.exchanges.write' } } } } } })) throw new ForbiddenException('Se requiere permiso para modificar operaciones cambiarias.');
      if (check.status === dto.status) return { ...check, photoPath: undefined, unchanged: true };
      if (check.status === 'CLEARED' && check.payableId && dto.status === 'REJECTED') {
        if (!dto.reason?.trim()) throw new BadRequestException('Indicá el motivo de rechazo.');
        const entries = await tx.financialMovement.findMany({ where: { checkId: id, reversalOfId: null, reversedBy: null } });
        await this.reverseEntries(tx, entries, actor, dto.reason);
        const p = await tx.accountPayable.findUniqueOrThrow({ where: { id: check.payableId } });
        const paidAmount = p.paidAmount.minus(check.amount);
        if (paidAmount.lt(0)) throw new ConflictException('Saldo de obligación inconsistente.');
        await tx.accountPayable.update({ where: { id: p.id }, data: { paidAmount, status: paidAmount.gt(0) ? 'PARTIALLY_PAID' : 'PENDING' } });
        const after = await tx.check.update({ where: { id }, data: { status: 'REJECTED', rejectedAt: new Date() } });
        await this.log(tx, actor, 'CHECK_STATUS_CHANGED', 'Check', id, { status: check.status }, { status: after.status, reason: dto.reason });
        return { ...after, photoPath: undefined };
      }
      if (check.status === 'CLEARED' && check.paymentId && dto.status === 'REJECTED') {
        if (!dto.reason?.trim()) throw new BadRequestException('Indicá el motivo del rechazo.');
        await this.reverseCheck(tx, id, actor, dto.reason);
        await this.restorePayment(tx, check.paymentId, actor, dto.reason);
        const after = await tx.check.update({ where: { id }, data: { status: 'REJECTED', rejectedAt: new Date() } });
        await this.log(tx, actor, 'CHECK_STATUS_CHANGED', 'Check', id, { status: check.status }, { status: 'REJECTED', reason: dto.reason }, ip, ua);
        return { ...after, photoPath: undefined };
      }
       if (check.status === 'CLEARED' && check.exchangeId && dto.status === 'REJECTED') {
         if (!dto.reason?.trim()) throw new BadRequestException('Indicá el motivo del rechazo.');
         await this.reverseCheck(tx, id, actor, dto.reason);
         const after = await tx.check.update({ where: { id }, data: { status: 'REJECTED', rejectedAt: new Date() } });
         await this.log(tx, actor, 'CHECK_STATUS_CHANGED', 'Check', id, { status: check.status }, { status: 'REJECTED', reason: dto.reason }, ip, ua);
         return { ...after, photoPath: undefined };
       }
       if (['CLEARED', 'REJECTED', 'CANCELED'].includes(check.status) || (check.type === 'RECEIVED' && check.status === 'DELIVERED')) throw new BadRequestException('El estado es terminal. Para un cheque acreditado utilizá una reversión financiera.');
      if (check.paymentId && dto.status === 'DELIVERED') throw new BadRequestException('No se puede entregar un cheque de cliente pendiente de cobro.');
      if (dto.status === 'PENDING' || (dto.status === 'DEPOSITED' && (check.type !== 'RECEIVED' || check.status !== 'PENDING')) || (dto.status === 'DELIVERED' && check.status !== 'PENDING')) throw new BadRequestException('Transición de estado inválida.');
      const occurredAt = dto.occurredAt ? date(dto.occurredAt) : new Date();
      if (occurredAt > new Date()) throw new BadRequestException('La fecha no puede ser futura.');
      const common = { currency: check.currency, amount: check.amount, occurredAt, createdById: actor, checkId: id, sourceType: 'CHECK', sourceId: id, notes: dto.reason, paymentId: check.paymentId || undefined, payableId: check.payableId || undefined };
      const state: Prisma.CheckUncheckedUpdateInput = { status: dto.status };
      const cycle = await tx.financialMovement.count({ where: { checkId: id, type: 'REVERSAL' } });
      if (dto.status === 'CLEARED') {
        const bank = await this.account(tx, dto.settlementAccountId || check.accountId, check.currency);
         if (bank.type !== 'BANK') throw new BadRequestException('Seleccioná la cuenta bancaria.');
         if (check.exchangeId && check.type === 'RECEIVED') {
           const leg = await tx.exchangeLeg.findUnique({ where: { checkId: id } });
           if (!leg || bank.id !== leg.accountId) throw new BadRequestException('La acreditación debe realizarse en el banco de destino de la operación cambiaria.');
         }
        if (check.type === 'RECEIVED') {
          await this.post(tx, { ...common, accountId: check.accountId, type: 'CHECK_CLEARING_OUT', direction: 'EXPENSE', description: `Salida por acreditación cheque ${check.number}`, idempotencyKey: `check:${id}:${cycle}:out` });
          await this.post(tx, { ...common, accountId: bank.id, type: 'CHECK_CLEARING_IN', direction: 'INCOME', description: `Acreditación cheque ${check.number}`, idempotencyKey: `check:${id}:${cycle}:in` });
        } else {
          if (bank.id !== check.accountId) throw new BadRequestException('El débito debe corresponder al banco emisor.');
          await this.post(tx, { ...common, accountId: bank.id, type: 'CHECK_SETTLEMENT', direction: 'EXPENSE', description: `Débito cheque ${check.number}`, idempotencyKey: `check:${id}:${cycle}:debit` });
          if (check.payableId) {
            const p = await tx.accountPayable.findUniqueOrThrow({ where: { id: check.payableId } });
            const paidAmount = p.paidAmount.plus(check.amount);
            if (p.status === 'CANCELED' || paidAmount.gt(p.totalAmount)) throw new BadRequestException('El cheque supera el saldo de la deuda.');
            await tx.accountPayable.update({ where: { id: p.id }, data: { paidAmount, status: paidAmount.equals(p.totalAmount) ? 'PAID' : 'PARTIALLY_PAID' } });
            await this.log(tx, actor, 'ACCOUNT_PAYABLE_PAYMENT_REGISTERED', 'AccountPayable', p.id, p, { paidAmount: paidAmount.toString(), checkId: check.id });
          }
        }
        state.clearedAt = occurredAt; state.settlementAccountId = bank.id;
        if (check.paymentId) {
          const payment = await tx.payment.findUniqueOrThrow({ where: { id: check.paymentId }, include: { sale: { include: { installments: { orderBy: { number: 'asc' } }, payments: { include: { allocations: true } } } } } });
          if (payment.status !== 'PENDING_COLLECTION' || payment.sale.status !== 'CONFIRMED') throw new BadRequestException('Cobro no disponible para acreditar.');
          const collected = payment.sale.payments.filter(p => p.status === 'CONFIRMED').reduce((sum, p) => sum.plus(p.amount), decimal(0));
          if (collected.plus(payment.amount).gt(payment.sale.finalPrice)) throw new BadRequestException('El cheque supera la deuda actual.');
          let left = payment.amount;
          // A down payment is not an installment payment.
          const isDownPayment = payment.purpose === 'DOWN_PAYMENT';
          if (!isDownPayment && !payment.targetInstallmentId) {
            const allocated = payment.sale.payments.filter(p => p.status === 'CONFIRMED').reduce((sum, p) => p.allocations.reduce((s, a) => s.plus(a.amount), sum), decimal(0));
            const unpaidDownPayment = Prisma.Decimal.max(payment.sale.downPayment.minus(collected.minus(allocated)), decimal(0));
            left = Prisma.Decimal.max(left.minus(unpaidDownPayment), decimal(0));
          }
          const targets = payment.targetInstallmentId ? payment.sale.installments.filter(i => i.id === payment.targetInstallmentId) : payment.sale.installments;
          if (payment.targetInstallmentId && (!targets.length || targets[0].totalAmount.minus(targets[0].paidAmount).lt(left))) throw new BadRequestException('El cheque supera el saldo de la cuota elegida.');
          for (const inst of isDownPayment ? [] : targets) {
            if (left.lte(0) || inst.status === 'CANCELED') continue;
            const take = Prisma.Decimal.min(left, inst.totalAmount.minus(inst.paidAmount));
            if (take.lte(0)) continue;
            await tx.paymentAllocation.create({ data: { paymentId: payment.id, installmentId: inst.id, amount: take } });
            const paidAmount = inst.paidAmount.plus(take);
            await tx.saleInstallment.update({ where: { id: inst.id }, data: { paidAmount, status: paidAmount.gte(inst.totalAmount) ? 'PAID' : 'PARTIALLY_PAID', paidAt: paidAmount.gte(inst.totalAmount) ? occurredAt : null } });
            left = left.minus(take);
          }
          await tx.payment.update({ where: { id: payment.id }, data: { status: 'CONFIRMED', collectedAt: occurredAt } });
          await this.log(tx, actor, 'PAYMENT_REGISTERED', 'Payment', payment.id, { status: payment.status }, { status: 'CONFIRMED', collectedAt: occurredAt });
        }
      }
      if (['REJECTED', 'CANCELED', 'DELIVERED'].includes(dto.status)) {
        if (!dto.reason?.trim() && ['REJECTED', 'CANCELED'].includes(dto.status)) throw new BadRequestException('Indicá el motivo.');
        if (check.type === 'RECEIVED') await this.post(tx, { ...common, accountId: check.accountId, type: 'CHECK_CUSTODY_OUT', direction: 'EXPENSE', description: `Retiro de cartera cheque ${check.number}: ${dto.status}`, idempotencyKey: `check:${id}:withdraw` });
        if (dto.status === 'DELIVERED') state.deliveredAt = occurredAt;
        if (dto.status === 'REJECTED') state.rejectedAt = occurredAt;
        if (dto.status === 'CANCELED') state.voidedAt = occurredAt;
        if (check.paymentId) await this.restorePayment(tx, check.paymentId, actor, dto.reason || dto.status);
      }
      const after = await tx.check.update({ where: { id }, data: state });
      await this.log(tx, actor, 'CHECK_STATUS_CHANGED', 'Check', id, { status: check.status }, { status: after.status, reason: dto.reason, occurredAt }, ip, ua);
      return { ...after, photoPath: undefined, amount: number(after.amount) };
  }

  /** Atomically advances the exchange legs attached to a check as its clearing/crediting settles. */
  private async syncExchangeAfterCheck(tx: Prisma.TransactionClient, checkId: string, status: string, actor: string, reason: string) {
    const check = await tx.check.findUnique({ where: { id: checkId }, include: { exchangeLeg: true } });
    const leg = check?.exchangeLeg;
    if (!leg || !check?.exchangeId) return;
    const exchange = await tx.exchangeOperation.findUnique({ where: { id: check.exchangeId } });
    if (!exchange || exchange.status === 'VOIDED' || exchange.kind === 'OWN_TRANSFER') return;
    if (status === 'CLEARED') {
      const movement = await tx.financialMovement.findFirst({
        where: { checkId, reversalOfId: null, type: check.type === 'RECEIVED' ? 'CHECK_CLEARING_IN' : 'CHECK_SETTLEMENT' },
        orderBy: { createdAt: 'desc' },
      });
      if (!movement) throw new BadRequestException('No se encontró el movimiento de liquidación del cheque.');
      if (leg.status === 'RELEASED' && leg.movementId === movement.id) return;
      if (leg.status === 'CANCELED') throw new ConflictException('El cheque pertenece a una pierna anulada de la operación cambiaria.');
      await tx.exchangeLeg.update({ where: { id: leg.id }, data: { status: 'RELEASED', movementId: movement.id, releasedAt: new Date() } });
      await this.log(tx, actor, 'EXCHANGE_LEG_RELEASED', 'ExchangeLeg', leg.id, { status: leg.status }, { status: 'RELEASED', checkId, movementId: movement.id });
      // Never release the agency's counterpart before every check leg is effectively credited/debited.
      const pendingChecks = await tx.exchangeLeg.count({ where: { exchangeId: exchange.id, checkId: { not: null }, status: 'PENDING' } });
      if (pendingChecks === 0) {
        const held = await tx.exchangeLeg.findMany({ where: { exchangeId: exchange.id, status: 'PENDING', checkId: null } });
        for (const pending of held) await this.releaseExchangeLeg(tx, exchange, pending, actor, movement.occurredAt);
      }
     } else if (['REJECTED', 'CANCELED'].includes(status)) {
       const commissions = await tx.financialMovement.findMany({ where: { exchangeId: exchange.id, type: 'EXCHANGE_COMMISSION', reversalOfId: null, reversedBy: null } });
       await this.reverseEntries(tx, commissions, actor, reason || 'Rechazo de cheque vinculado');
      if (leg.status !== 'CANCELED') {
        await tx.exchangeLeg.update({ where: { id: leg.id }, data: { status: 'CANCELED', movementId: null } });
        await this.log(tx, actor, 'EXCHANGE_LEG_RELEASED', 'ExchangeLeg', leg.id, { status: leg.status, movementId: leg.movementId }, { status: 'CANCELED', checkId, reason });
      }
      // If a check leg was already effective, undo the counterpart so the operation never stays unbalanced.
      const others = await tx.exchangeLeg.findMany({ where: { exchangeId: exchange.id, status: { in: ['RELEASED', 'PENDING'] } } });
      for (const item of others) {
        if (item.movementId) {
          const movement = await tx.financialMovement.findUnique({ where: { id: item.movementId } });
          if (movement) await this.reverseEntries(tx, [movement], actor, reason || 'Rechazo de cheque vinculado');
        }
        await tx.exchangeLeg.update({ where: { id: item.id }, data: { status: 'CANCELED', movementId: null } });
        await this.log(tx, actor, 'EXCHANGE_LEG_RELEASED', 'ExchangeLeg', item.id, { status: item.status, movementId: item.movementId }, { status: 'CANCELED', checkId, reason });
      }
    }
    const settlementStatus = await this.refreshExchangeStatus(tx, exchange.id);
    if (settlementStatus === 'COMPLETED') await this.postExchangeCommission(tx, exchange, actor);
  }

  async releaseExchangeLeg(tx: Prisma.TransactionClient, exchange: { id: string; counterpartyName: string | null; reference: string | null; notes: string | null }, leg: { id: string; accountId: string; currency: Currency; amount: Prisma.Decimal; direction: MovementDirection }, actor: string, occurredAt = new Date()) {
    const movement = await this.post(tx, {
      accountId: leg.accountId, currency: leg.currency, direction: leg.direction,
      type: leg.direction === 'INCOME' ? 'CURRENCY_EXCHANGE_IN' : 'CURRENCY_EXCHANGE_OUT',
      amount: decimal(leg.amount), occurredAt,
      description: `Cambio de monedas ${leg.direction === 'INCOME' ? 'recibido' : 'entregado'}${exchange.counterpartyName ? ` · ${exchange.counterpartyName}` : ''}`,
      createdById: actor, sourceType: 'EXCHANGE', sourceId: exchange.id, exchangeId: exchange.id,
      idempotencyKey: `exchange:${exchange.id}:leg:${leg.id}`,
      reference: exchange.reference, notes: exchange.notes,
    });
    await tx.exchangeLeg.update({ where: { id: leg.id }, data: { status: 'RELEASED', movementId: movement.id, releasedAt: new Date() } });
    await this.log(tx, actor, 'EXCHANGE_LEG_RELEASED', 'ExchangeLeg', leg.id, { status: 'PENDING' }, { status: 'RELEASED', movementId: movement.id });
    return movement;
  }

  /** Explicit commission is a separate INCOME, never the exchanged amount or an implicit spread. */
  async postExchangeCommission(tx: Prisma.TransactionClient, exchange: { id: string; feeAmount: Prisma.Decimal; commissionCurrency: Currency | null; commissionAccountId: string | null; counterpartyName: string | null; reference: string | null; notes: string | null }, actor: string, occurredAt = new Date()) {
    if (!exchange.feeAmount || decimal(exchange.feeAmount).lte(0) || !exchange.commissionCurrency || !exchange.commissionAccountId) return null;
    const existing = await tx.financialMovement.findUnique({ where: { idempotencyKey: `exchange:${exchange.id}:commission` } });
    if (existing) return existing;
    const movement = await this.post(tx, {
      accountId: exchange.commissionAccountId, currency: exchange.commissionCurrency, direction: 'INCOME',
      type: 'EXCHANGE_COMMISSION', amount: decimal(exchange.feeAmount), occurredAt,
      description: `Comisión por cambio de monedas${exchange.counterpartyName ? ` · ${exchange.counterpartyName}` : ''}`,
      createdById: actor, sourceType: 'EXCHANGE', sourceId: exchange.id, exchangeId: exchange.id,
      idempotencyKey: `exchange:${exchange.id}:commission`,
      reference: exchange.reference, notes: exchange.notes,
    });
    await this.log(tx, actor, 'FINANCIAL_MOVEMENT_CREATED', 'FinancialMovement', movement.id, undefined, { ...movement, proofPath: undefined });
    return movement;
  }

  async refreshExchangeStatus(tx: Prisma.TransactionClient, exchangeId: string) {
    const legs = await tx.exchangeLeg.findMany({ where: { exchangeId } });
    const released = legs.filter(l => l.status === 'RELEASED').length;
    const canceled = legs.filter(l => l.status === 'CANCELED').length;
    const settlementStatus = legs.length > 0 && released === legs.length ? 'COMPLETED' : released === 0 ? (canceled > 0 ? 'CANCELED' : 'PENDING') : 'PARTIAL';
    await tx.exchangeOperation.update({ where: { id: exchangeId }, data: { settlementStatus } });
    return settlementStatus;
  }

  async listCashAudits(accountId?: string) {
    return this.prisma.$transaction(async tx => {
      const items = await tx.cashAudit.findMany({ where: { accountId }, include: { account: { select: { id: true, name: true, currency: true } }, createdBy: { select: { id: true, name: true } } }, orderBy: { createdAt: 'desc' }, take: 100 });
      for (const item of items) {
        if (item.status !== 'OPEN') continue;
        const sums = await tx.financialMovement.groupBy({ by: ['direction'], where: { accountId: item.accountId, status: posted, createdAt: { gte: item.createdAt } }, _sum: { amount: true } });
        item.periodIncome = sums.find(s => s.direction === 'INCOME')?._sum.amount || decimal(0);
        item.periodExpense = sums.find(s => s.direction === 'EXPENSE')?._sum.amount || decimal(0);
        item.expectedBalance = await this.balance(tx, item.accountId);
      }
      return { items };
    }, { isolationLevel: 'RepeatableRead' });
  }
  async openCashAudit(dto: Dto.OpenCashAuditDto, actor: string) {
    return this.execute('cash.open', dto, actor, async tx => {
      const account = await this.account(tx, dto.accountId);
      if (account.type !== 'CASH') throw new BadRequestException('Solo cajas físicas.');
      if (await tx.cashAudit.findFirst({ where: { accountId: account.id, status: 'OPEN' } })) throw new ConflictException('La caja ya tiene un arqueo abierto.');
      const balance = await this.balance(tx, account.id);
      const startedAt = new Date();
      const result = await tx.cashAudit.create({ data: { accountId: account.id, auditedAt: startedAt, periodFrom: startedAt, createdAt: startedAt, openingBalance: balance, expectedBalance: balance, countedBalance: 0, difference: 0, status: 'OPEN', notes: dto.notes, createdById: actor } });
      await this.log(tx, actor, 'CASH_AUDIT_CREATED', 'CashAudit', result.id, undefined, result);
      return result;
    });
  }
  async closeCashAudit(id: string, dto: Dto.CloseCashAuditDto, actor: string) {
    return this.execute(`cash.close:${id}`, dto, actor, async tx => {
      const before = await tx.cashAudit.findUnique({ where: { id } });
      if (!before || before.status !== 'OPEN') throw new BadRequestException('Arqueo abierto no encontrado.');
      await this.account(tx, before.accountId);
      const income = await tx.financialMovement.aggregate({ where: { accountId: before.accountId, status: posted, direction: 'INCOME', createdAt: { gte: before.createdAt } }, _sum: { amount: true } });
      const expense = await tx.financialMovement.aggregate({ where: { accountId: before.accountId, status: posted, direction: 'EXPENSE', createdAt: { gte: before.createdAt } }, _sum: { amount: true } });
      const expectedBalance = await this.balance(tx, before.accountId), countedBalance = decimal(dto.countedBalance);
      const after = await tx.cashAudit.update({ where: { id }, data: { status: 'CONFIRMED', auditedAt: new Date(), periodTo: new Date(), periodIncome: income._sum.amount || 0, periodExpense: expense._sum.amount || 0, expectedBalance, countedBalance, difference: countedBalance.minus(expectedBalance), notes: dto.notes || before.notes } });
      await this.log(tx, actor, 'CASH_AUDIT_CREATED', 'CashAudit', id, before, after);
      return after;
    });
  }
  async createCashAudit(dto: Dto.CreateCashAuditDto, actor: string, ip?: string | null, ua?: string | null) {
    return this.execute('cash.count', dto, actor, async tx => {
      const account = await this.account(tx, dto.accountId);
      if (account.type !== 'CASH') throw new BadRequestException('Solo cajas físicas.');
      const end = dto.periodTo ? date(dto.periodTo) : new Date();
      if (dto.periodTo) end.setUTCHours(23, 59, 59, 999);
      if (end > new Date()) end.setTime(Date.now());
      const start = dto.periodFrom ? date(dto.periodFrom) : account.openingDate;
      if (start > end || start < account.openingDate) throw new BadRequestException('Período inválido.');
      const previous = await tx.cashAudit.findFirst({ where: { accountId: account.id, status: 'OPEN' } });
      if (previous) throw new ConflictException('Cerrá el arqueo abierto de esta caja.');
      const openingBalance = await this.balance(tx, account.id, start, true);
      const sums = await tx.financialMovement.groupBy({ by: ['direction'], where: { accountId: account.id, status: posted, occurredAt: { gte: start, lte: end } }, _sum: { amount: true } });
      const periodIncome = sums.find(s => s.direction === 'INCOME')?._sum.amount || decimal(0);
      const periodExpense = sums.find(s => s.direction === 'EXPENSE')?._sum.amount || decimal(0);
      const expectedBalance = openingBalance.plus(periodIncome).minus(periodExpense), countedBalance = decimal(dto.countedBalance);
      const result = await tx.cashAudit.create({ data: { accountId: account.id, auditedAt: end, periodFrom: start, periodTo: end, openingBalance, periodIncome, periodExpense, expectedBalance, countedBalance, difference: countedBalance.minus(expectedBalance), notes: dto.notes, createdById: actor } });
      await this.log(tx, actor, 'CASH_AUDIT_CREATED', 'CashAudit', result.id, undefined, result, ip, ua);
      return result;
    });
  }

  async opening() { return (await this.prisma.systemSetting.findUnique({ where: { key: 'finance.opening' } }))?.value || null; }
  async configureOpening(dto: Dto.FinancialOpeningDto, actor: string) {
    return this.execute('finance.opening', dto, actor, async tx => {
      if (await tx.systemSetting.findUnique({ where: { key: 'finance.opening' } })) throw new ConflictException('La apertura ya fue fijada; no se puede cambiar retroactivamente.');
      if (!dto.reconciliationNotes.trim() || date(dto.openingDate) > new Date()) throw new BadRequestException('Completá fecha válida y acta de conciliación.');
      const earliest = await tx.financialMovement.findFirst({ orderBy: { occurredAt: 'asc' } });
      if (earliest && earliest.occurredAt < date(dto.openingDate)) throw new BadRequestException('Ya hay movimientos anteriores a esa fecha.');
      const value = { openingDate: dto.openingDate, reconciliationNotes: dto.reconciliationNotes, actorId: actor, confirmedAt: new Date().toISOString(), commercialIntegrationEnabled: true };
      const setting = await tx.systemSetting.create({ data: { key: 'finance.opening', value, description: 'Acta de apertura financiera. Sin importación de históricos.' } });
      await this.log(tx, actor, 'FINANCIAL_ACCOUNT_UPDATED', 'SystemSetting', setting.id, undefined, value);
      return value;
    });
  }

  /** Cash-basis commercial activity. Originals and their reversals stay in their own
   * posting periods; custody, opening, transfers and exchanged principal never enter.
   * Exchange commissions remain separately reported by summary, not commercial sales. */
  async cashFlow(query: Dto.ListMovementsQueryDto = {}) {
    const now = new Date();
    const from = query.dateFrom ? date(query.dateFrom) : new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const to = query.dateTo ? date(query.dateTo) : new Date(now);
    to.setUTCHours(23, 59, 59, 999);
    if (from > to) throw new BadRequestException('Período inválido.');
    const previousTo = new Date(from.getTime() - 1);
    const previousFrom = new Date(from.getTime() - (to.getTime() - from.getTime() + 1));
    // Full calendar months compare to the full previous calendar month.
    if (from.getUTCDate() === 1 && to.getTime() === Date.UTC(from.getUTCFullYear(), from.getUTCMonth() + 1, 1) - 1) {
      previousFrom.setTime(Date.UTC(from.getUTCFullYear(), from.getUTCMonth() - 1, 1));
    }
    const seriesFrom = new Date(Date.UTC(to.getUTCFullYear(), to.getUTCMonth() - 5, 1));
    const seriesTo = new Date(Math.min(to.getTime(), now.getTime()));
    const start = new Date(Math.min(previousFrom.getTime(), seriesFrom.getTime(), from.getTime()));
    const rows = await this.prisma.financialMovement.findMany({
      where: { ...commercialScope, status: posted, occurredAt: { gte: start, lte: to } },
      select: { occurredAt: true, currency: true, amount: true, direction: true, reversalOf: { select: { direction: true } } },
    });
    const bucket = () => ({ income: { ARS: decimal(0), USD: decimal(0) }, expense: { ARS: decimal(0), USD: decimal(0) } });
    const current = bucket(), previous = bucket();
    const months = Array.from({ length: 6 }, (_, i) => ({ month: new Date(Date.UTC(to.getUTCFullYear(), to.getUTCMonth() - 5 + i, 1)).toISOString().slice(0, 7), ...bucket() }));
    const add = (target: ReturnType<typeof bucket>, row: typeof rows[number]) => {
      const key = (row.reversalOf?.direction || row.direction) === 'INCOME' ? 'income' : 'expense';
      target[key][row.currency] = row.reversalOf ? target[key][row.currency].minus(row.amount) : target[key][row.currency].plus(row.amount);
    };
    for (const row of rows) {
      if (row.occurredAt >= from && row.occurredAt <= to) add(current, row);
      if (row.occurredAt >= previousFrom && row.occurredAt <= previousTo) add(previous, row);
      const month = months.find(m => m.month === row.occurredAt.toISOString().slice(0, 7));
      if (month && row.occurredAt <= seriesTo) add(month, row);
    }
    const serialize = (b: ReturnType<typeof bucket>) => ({ income: { ARS: number(b.income.ARS), USD: number(b.income.USD) }, expense: { ARS: number(b.expense.ARS), USD: number(b.expense.USD) } });
    return { period: { from, to, ...serialize(current) }, previous: { from: previousFrom, to: previousTo, ...serialize(previous) }, months: months.map(m => ({ month: m.month, ...serialize(m) })), basis: 'CASH_COMMERCIAL', seriesTo };
  }

  async summary(query: Dto.ListMovementsQueryDto = {}) {
    const accounts = await this.listAccounts();
    const now = new Date(), from = query.dateFrom ? date(query.dateFrom) : new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const to = query.dateTo ? date(query.dateTo) : now;
    if (query.dateTo) to.setUTCHours(23, 59, 59, 999);
    if (from > to) throw new BadRequestException('Período inválido.');
    const rows = await this.prisma.financialMovement.findMany({ where: { ...commercialScope, status: posted, occurredAt: { gte: from, lte: to } }, include: { reversalOf: { select: { direction: true } } } });
    const income: any = { ARS: decimal(0), USD: decimal(0) }, expense: any = { ARS: decimal(0), USD: decimal(0) };
    for (const row of rows) {
      const direction = row.reversalOf?.direction || row.direction;
      const target = direction === 'INCOME' ? income : expense;
      target[row.currency] = row.reversalOf ? target[row.currency].minus(row.amount) : target[row.currency].plus(row.amount);
    }
    for (const c of ['ARS', 'USD']) { income[c] = number(income[c]); expense[c] = number(expense[c]); }
    const payables = await this.prisma.accountPayable.findMany({ where: { status: { notIn: ['PAID', 'CANCELED'] } }, orderBy: { dueDate: 'asc' } });
    const debts: any = { ARS: decimal(0), USD: decimal(0) };
    for (const p of payables) debts[p.currency] = debts[p.currency].plus(p.totalAmount.minus(p.paidAmount));
    const commissions = await this.prisma.financialMovement.findMany({ where: { status: posted, occurredAt: { gte: from, lte: to }, OR: [{ type: 'EXCHANGE_COMMISSION' }, { type: 'REVERSAL', reversalOf: { type: 'EXCHANGE_COMMISSION' } }] }, include: { reversalOf: { select: { direction: true } } } });
    const exchangeCommissions: any = { ARS: decimal(0), USD: decimal(0) };
    for (const c of commissions) {
      exchangeCommissions[c.currency] = c.reversalOf ? exchangeCommissions[c.currency].minus(c.amount) : exchangeCommissions[c.currency].plus(c.amount);
    }
    const checks = await this.prisma.check.findMany({ where: { type: 'RECEIVED', status: { in: ['PENDING', 'DEPOSITED'] } }, orderBy: { dueDate: 'asc' }, take: 20 });
    const movements = await this.listMovements({ limit: 15 });
    return { accounts: accounts.items, totals: accounts.totals, period: { from, to, income, expense }, exchangeCommissions: { ARS: number(exchangeCommissions.ARS), USD: number(exchangeCommissions.USD) }, debts: { totals: { ARS: number(debts.ARS), USD: number(debts.USD) }, items: payables.slice(0, 10).map(p => ({ ...p, balance: number(p.totalAmount.minus(p.paidAmount)), status: this.payableStatus(p) })) }, checks: { upcoming: checks.map(({ photoPath, ...c }) => ({ ...c, amount: number(c.amount) })) }, lastMovements: movements.items, opening: await this.opening() };
  }

  async saveFile(data: string, imageOnly = false) {
    const match = /^data:(image\/(png|jpeg|webp)|application\/pdf);base64,([A-Za-z0-9+/=]+)$/.exec(data);
    if (!match || (imageOnly && match[1] === 'application/pdf')) throw new BadRequestException('Archivo inválido. Usá JPG, PNG, WebP o PDF (solo comprobantes).');
    const bytes = Buffer.from(match[3], 'base64'), ext = match[2] === 'jpeg' ? 'jpg' : match[2] || 'pdf';
    const valid = ext === 'png' ? bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')) : ext === 'jpg' ? bytes.subarray(0, 3).equals(Buffer.from('ffd8ff', 'hex')) : ext === 'webp' ? bytes.subarray(0, 4).toString() === 'RIFF' && bytes.subarray(8, 12).toString() === 'WEBP' : bytes.subarray(0, 5).toString() === '%PDF-';
    if (!valid || bytes.length > 3 * 1024 * 1024) throw new BadRequestException('Firma o tamaño inválido (máximo 3 MiB).');
    const filename = `${randomUUID()}.${ext}`;
    await mkdir(storage(), { recursive: true });
    await writeFile(path.join(storage(), filename), bytes, { flag: 'wx' });
    return filename;
  }
  async file(id: string, kind: 'movement' | 'check' | 'exchange') {
    const record = kind === 'movement' ? await this.prisma.financialMovement.findUnique({ where: { id }, select: { proofPath: true } })
      : kind === 'exchange' ? await this.prisma.exchangeOperation.findUnique({ where: { id }, select: { proofPath: true } })
      : await this.prisma.check.findUnique({ where: { id }, select: { photoPath: true, paymentId: true } });
    const filename = (record as any)?.proofPath || (record as any)?.photoPath;
    if (!filename || filename !== path.basename(filename)) throw new NotFoundException('Archivo no encontrado.');
    // Existing Etapa-5 files stay in their protected payment directory.
    const dir = kind === 'check' && (record as any).paymentId ? path.resolve(process.env.PAYMENT_PROOF_DIR || 'storage/payments') : storage();
    try { return { bytes: await readFile(path.join(dir, filename)), contentType: ({ '.pdf': 'application/pdf', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' } as any)[path.extname(filename)] || 'application/octet-stream' }; }
    catch { throw new NotFoundException('Archivo no encontrado.'); }
  }
}
