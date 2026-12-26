import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Currency, Prisma } from '@prisma/client';
import { createHash } from 'crypto';
import { unlink } from 'fs/promises';
import path from 'path';
import { PrismaService } from '../../common/prisma/prisma.service';
import { FinanceService } from '../finance/finance.service';
import { CreateExchangeDto, ListExchangesQueryDto, PreviewExchangeDto, VoidExchangeDto } from './dto/exchange.dto';

const decimal = (value: Prisma.Decimal | string | number) => new Prisma.Decimal(value);
const amountNumber = (value: Prisma.Decimal | string | number) => Number(decimal(value).toFixed(2));
const rateNumber = (value: Prisma.Decimal | string | number) => Number(decimal(value).toFixed(6));
const date = (value: string) => {
  const result = new Date(value.length === 10 ? `${value}T00:00:00.000Z` : value);
  if (!Number.isFinite(result.getTime()) || (value.length === 10 && result.toISOString().slice(0, 10) !== value)) throw new BadRequestException('Fecha de calendario inválida.');
  return result;
};
const canonical = (value: any): string => {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') return `{${Object.keys(value).filter(k => value[k] !== undefined).sort().map(k => `${JSON.stringify(k)}:${canonical(value[k])}`).join(',')}}`;
  return JSON.stringify(value);
};
const storage = () => path.resolve(process.env.FINANCIAL_PROOF_DIR || 'storage/finance');

interface Plan {
  occurredAt: Date;
  from: any;
  to: any;
  fromAmount: Prisma.Decimal;
  toAmount: Prisma.Decimal;
  implicitRate: Prisma.Decimal;
  referenceRate: Prisma.Decimal | null;
  feeAmount: Prisma.Decimal;
  feeCurrency: Currency | null;
  feeAccount: any | null;
  checkWallet: any | null;
  profitability: any;
  previewAccounts: any[];
  issues: string[];
  checkSettlement: string | null;
}

@Injectable()
export class ExchangeService {
  constructor(private readonly prisma: PrismaService, private readonly finance: FinanceService) {}

  private keyFor(dto: CreateExchangeDto, actor: string) {
    if (dto.idempotencyKey?.trim()) return dto.idempotencyKey.trim();
    const hash = createHash('sha256').update(`${canonical({ ...dto, idempotencyKey: undefined })}:${actor}`).digest('hex');
    return `auto:${hash.slice(0, 40)}`;
  }

  /** Shared by preview and create. Preview collects issues; create enforces them atomically. */
  private async plan(tx: Prisma.TransactionClient, dto: PreviewExchangeDto): Promise<Plan> {
    const issues: string[] = [];
    let occurredAt: Date;
    try {
      occurredAt = date(dto.occurredAt);
      if (occurredAt > new Date()) issues.push('La fecha de la operación no puede ser futura.');
    } catch (e: any) {
      issues.push(e.message || 'Fecha inválida.');
      occurredAt = new Date();
    }
    const fromAmount = decimal(dto.fromAmount);
    const toAmount = decimal(dto.toAmount);
    const feeAmount = dto.feeAmount ? decimal(dto.feeAmount) : decimal(0);
    const referenceRate = dto.referenceRate ? decimal(dto.referenceRate) : null;
    if (fromAmount.lte(0) || toAmount.lte(0)) issues.push('Ambos importes deben ser positivos.');
    if (feeAmount.lt(0)) issues.push('La comisión no puede ser negativa.');
    if (referenceRate && referenceRate.lte(0)) issues.push('La cotización de referencia debe ser positiva.');
    if (dto.fromAccountId === dto.toAccountId) issues.push('La cuenta de origen y la de destino deben ser distintas.');

    const ids = [dto.fromAccountId, dto.toAccountId, dto.feeAccountId, dto.check?.checkWalletAccountId].filter(Boolean) as string[];
    const accounts = await tx.financialAccount.findMany({ where: { id: { in: ids } } });
    const byId = new Map(accounts.map(a => [a.id, a]));
    const from = byId.get(dto.fromAccountId);
    const to = byId.get(dto.toAccountId);
    for (const [label, acc] of [['origen', from], ['destino', to]] as const) {
      if (!acc) issues.push(`La cuenta de ${label} no existe.`);
      else if (!acc.isActive) issues.push(`La cuenta de ${label} está inactiva.`);
      else if (!['CASH', 'BANK'].includes(acc.type)) issues.push(`La cuenta de ${label} debe ser de efectivo o banco (no una cartera de cheques).`);
    }
    const sameCurrency = !!from && !!to && from.currency === to.currency;
    if (dto.kind === 'OWN_TRANSFER' && !sameCurrency) issues.push('Una transferencia entre cuentas propias requiere la misma moneda en origen y destino.');
    if (dto.kind === 'OWN_TRANSFER' && !fromAmount.equals(toAmount)) issues.push('La transferencia propia debe entregar y recibir el mismo importe.');
    if (dto.kind === 'THIRD_PARTY' && sameCurrency) issues.push('Un cambio de monedas requiere monedas distintas (ARS ↔ USD); para la misma moneda usá Transferencia propia.');
    if (dto.kind === 'OWN_TRANSFER' && (feeAmount.gt(0) || referenceRate)) issues.push('Las transferencias entre cuentas propias no tienen comisión, cotización ni rentabilidad.');

    let feeCurrency: Currency | null = null;
    let feeAccount: any = null;
    if (feeAmount.gt(0)) {
      feeCurrency = dto.feeCurrency || null;
      if (!feeCurrency) issues.push('Indicá la moneda de la comisión.');
      if (!dto.feeAccountId) issues.push('Indicá la cuenta donde se acredita la comisión.');
      feeAccount = dto.feeAccountId ? byId.get(dto.feeAccountId) : null;
      if (dto.feeAccountId && (!feeAccount || !feeAccount.isActive || !['CASH', 'BANK'].includes(feeAccount.type))) issues.push('La cuenta de la comisión no existe o no está activa.');
      if (feeCurrency && feeAccount && feeAccount.currency !== feeCurrency) issues.push('La moneda de la comisión no coincide con su cuenta.');
    }

    const implicitRate = !sameCurrency && from && to && fromAmount.gt(0) && toAmount.gt(0)
      ? (from.currency === 'ARS' ? fromAmount.div(toAmount) : toAmount.div(fromAmount)).toDecimalPlaces(6)
      : decimal(0);
    if (implicitRate.gte('100000000') || referenceRate?.gte('100000000')) issues.push('La cotización supera la precisión máxima permitida (8 enteros y 6 decimales).');
    for (const account of [from, to, feeAccount].filter(Boolean)) if (occurredAt < account.openingDate) issues.push(`La fecha es anterior a la apertura de ${account.name}.`);

    let checkWallet: any = null;
    let checkSettlement: string | null = null;
    if (dto.check) {
      if (dto.kind !== 'THIRD_PARTY') issues.push('Los cheques solo se usan en compras o ventas de moneda, no en transferencias propias.');
      if (dto.check.side === 'RECEIVED') {
        if (to?.type !== 'BANK') issues.push('Un cheque recibido requiere una cuenta bancaria de destino para su acreditación.');
        const currency = to?.currency;
        checkSettlement = 'Recibido: queda pendiente hasta su acreditación bancaria; no es dinero disponible.';
        if (dto.check.dueDate && date(dto.check.dueDate) < occurredAt) issues.push('El vencimiento del cheque no puede ser anterior a la operación.');
        if (dto.check.checkWalletAccountId) {
          checkWallet = byId.get(dto.check.checkWalletAccountId) || null;
          if (!checkWallet || checkWallet.type !== 'CHECK_WALLET' || checkWallet.currency !== currency || !checkWallet.isActive) issues.push('La cartera de cheques elegida no es válida para la moneda recibida.');
        } else if (currency) {
          const wallets = await tx.financialAccount.findMany({ where: { type: 'CHECK_WALLET', currency, isActive: true }, orderBy: { name: 'asc' } });
          if (wallets.length === 0) issues.push(`Configurá una cartera de cheques activa en ${currency} en Finanzas → Cuentas antes de recibir cheques en esta moneda.`);
          else if (wallets.length > 1) issues.push('Hay varias carteras de cheques activas: elegí una explícitamente.');
          else checkWallet = wallets[0];
        }
      } else {
        checkSettlement = 'Emitido: el débito y la entrega de la contraparte se liberan recién al acreditarse el cheque.';
        if (!from || from.type !== 'BANK') issues.push('Para entregar un cheque propio, la cuenta de origen debe ser un banco activo.');
        if (dto.check.dueDate && date(dto.check.dueDate) < occurredAt) issues.push('El vencimiento del cheque no puede ser anterior a la operación.');
      }
    }

    // Balances before/after (effective legs only; check legs remain pending until clearing).
    const affected = new Map<string, { account: any; before: Prisma.Decimal; after: Prisma.Decimal; onSettlement: Prisma.Decimal; deferred: boolean }>();
    const add = async (account: any | null | undefined) => {
      if (!account || affected.has(account.id)) return;
      const before = await this.finance.balance(tx, account.id);
      affected.set(account.id, { account, before, after: before, onSettlement: before, deferred: false });
    };
    await add(from); await add(to); await add(feeAccount); await add(checkWallet);
    if (checkWallet && dto.check?.side === 'RECEIVED') {
      const custody = affected.get(checkWallet.id)!;
      custody.after = custody.after.plus(toAmount);
      custody.deferred = true; // Custody only; removed from wallet on clearing, never available money.
    }
    if (from && affected.has(from.id)) {
      const entry = affected.get(from.id)!;
      entry.onSettlement = entry.onSettlement.minus(fromAmount);
      if (!dto.check) entry.after = entry.after.minus(fromAmount);
      else entry.deferred = true;
    }
    if (to && affected.has(to.id)) {
      const entry = affected.get(to.id)!;
      entry.onSettlement = entry.onSettlement.plus(toAmount);
      if (!dto.check) entry.after = entry.after.plus(toAmount);
      else entry.deferred = true;
    }
    if (feeAccount && affected.has(feeAccount.id) && feeAmount.gt(0)) {
      const entry = affected.get(feeAccount.id)!;
      entry.onSettlement = entry.onSettlement.plus(feeAmount);
      // With a pending check, the commission is posted only when every leg settles.
      if (!dto.check) entry.after = entry.after.plus(feeAmount);
      else entry.deferred = true;
    }
    if (from && affected.has(from.id) && affected.get(from.id)!.before.lt(fromAmount)) issues.push(`Saldo insuficiente en ${from.name}. No se permiten saldos negativos.`);

    const usdAmount = from?.currency === 'USD' ? fromAmount : to?.currency === 'USD' ? toAmount : decimal(0);
    const determined = !!referenceRate && dto.kind === 'THIRD_PARTY' && !sameCurrency;
    let spreadArs: number | null = null;
    if (determined && referenceRate && usdAmount.gt(0)) {
      // Agency buys USD (delivers ARS): gains when implicit < reference.
      // Agency sells USD (delivers USD): gains when implicit > reference.
      const factor = from?.currency === 'ARS' ? decimal(1) : decimal(-1);
      spreadArs = amountNumber(referenceRate.minus(implicitRate).mul(usdAmount).mul(factor));
    }
    const profitability = {
      determined,
      label: determined ? 'Determinada con cotización de referencia manual' : 'No determinada',
      spreadArs,
      basis: determined ? { referenceRate: rateNumber(referenceRate!), implicitRate: rateNumber(implicitRate), usdAmount: amountNumber(usdAmount) } : null,
      commissions: {
        ARS: feeAmount.gt(0) && feeCurrency === 'ARS' ? amountNumber(feeAmount) : 0,
        USD: feeAmount.gt(0) && feeCurrency === 'USD' ? amountNumber(feeAmount) : 0,
      },
      note: 'El importe intercambiado y las transferencias propias nunca se contabilizan como ganancia. La diferencia solo se informa si se ingresa una cotización de referencia manual.',
    };
    const previewAccounts = [...affected.values()].map(e => ({
      id: e.account.id, name: e.account.name, type: e.account.type, currency: e.account.currency,
      balanceBefore: amountNumber(e.before), balanceAfter: amountNumber(e.after),
      balanceAfterOnSettlement: amountNumber(e.onSettlement), deferred: e.deferred,
    }));
    return { occurredAt, from, to, fromAmount, toAmount, implicitRate, referenceRate, feeAmount, feeCurrency, feeAccount, checkWallet, profitability, previewAccounts, issues, checkSettlement };
  }

  async preview(dto: PreviewExchangeDto) {
    return this.prisma.$transaction(async tx => {
      try {
        const plan = await this.plan(tx, dto);
        return { ok: plan.issues.length === 0, issues: plan.issues, ...this.publicPlan(plan) };
      } catch (e: any) {
        return { ok: false, issues: [e.message || 'No se pudo calcular la vista previa.'], previewAccounts: [], profitability: null };
      }
    }, { isolationLevel: 'RepeatableRead' });
  }

  private publicPlan(plan: Plan) {
    return {
      fromAccount: plan.from ? { id: plan.from.id, name: plan.from.name, currency: plan.from.currency, type: plan.from.type } : null,
      toAccount: plan.to ? { id: plan.to.id, name: plan.to.name, currency: plan.to.currency, type: plan.to.type } : null,
      fromAmount: amountNumber(plan.fromAmount),
      toAmount: amountNumber(plan.toAmount),
      implicitRate: rateNumber(plan.implicitRate),
      referenceRate: plan.referenceRate ? rateNumber(plan.referenceRate) : null,
      feeAmount: amountNumber(plan.feeAmount),
      feeCurrency: plan.feeCurrency,
      feeAccount: plan.feeAccount ? { id: plan.feeAccount.id, name: plan.feeAccount.name, currency: plan.feeAccount.currency } : null,
      checkWallet: plan.checkWallet ? { id: plan.checkWallet.id, name: plan.checkWallet.name, currency: plan.checkWallet.currency } : null,
      checkSettlement: plan.checkSettlement,
      profitability: plan.profitability,
      previewAccounts: plan.previewAccounts,
    };
  }

  async create(dto: CreateExchangeDto, actor: string, ip?: string | null, ua?: string | null) {
    const key = this.keyFor(dto, actor);
    const request = { ...dto, idempotencyKey: key };
    return this.finance.execute('exchange.create', request, actor, async tx => {
      const plan = await this.plan(tx, dto);
      if (plan.issues.length) throw new BadRequestException(plan.issues.join(' | '));
      const proofPath = dto.proofData ? await this.finance.saveFile(dto.proofData) : null;
      try {
        const exchange = await tx.exchangeOperation.create({ data: {
          occurredAt: plan.occurredAt,
          kind: dto.kind,
          fromAccountId: plan.from.id, toAccountId: plan.to.id,
          fromCurrency: plan.from.currency, toCurrency: plan.to.currency,
          fromAmount: plan.fromAmount, toAmount: plan.toAmount,
          exchangeRate: plan.implicitRate,
          feeAmount: plan.feeAmount,
          commissionCurrency: plan.feeCurrency,
          commissionAccountId: plan.feeAccount?.id || null,
          referenceRate: plan.referenceRate,
          settlementStatus: 'PENDING',
          counterpartyName: dto.counterpartyName?.trim() || null,
          reference: dto.reference?.trim() || null,
          notes: dto.notes?.trim() || null,
          proofPath,
          idempotencyKey: `exchange:${key}`,
          createdById: actor,
        } });

        let checkId: string | null = null;
        if (dto.check) {
          const side = dto.check.side;
          const check = await this.finance.createCheckInTx(tx, {
            type: side,
            number: dto.check.number,
            bankName: dto.check.bankName,
            issuerName: dto.check.issuerName,
            beneficiaryName: dto.check.beneficiaryName,
            amount: amountNumber(side === 'RECEIVED' ? plan.toAmount : plan.fromAmount).toFixed(2),
            currency: side === 'RECEIVED' ? plan.to.currency : plan.from.currency,
            issueDate: dto.check.issueDate || dto.occurredAt,
            dueDate: dto.check.dueDate,
            accountId: side === 'RECEIVED' ? plan.checkWallet.id : plan.from.id,
            reference: dto.reference,
            notes: dto.notes,
            photoData: dto.check.photoData,
          }, actor, ip, ua, exchange.id);
          checkId = check.id;
        }

        const expenseLeg = await tx.exchangeLeg.create({ data: {
          exchangeId: exchange.id, direction: 'EXPENSE', accountId: plan.from.id, currency: plan.from.currency,
          amount: plan.fromAmount, status: 'PENDING', checkId: dto.check?.side === 'ISSUED' ? checkId : null,
        } });
        const incomeLeg = await tx.exchangeLeg.create({ data: {
          exchangeId: exchange.id, direction: 'INCOME', accountId: plan.to.id, currency: plan.to.currency,
          amount: plan.toAmount, status: 'PENDING', checkId: dto.check?.side === 'RECEIVED' ? checkId : null,
        } });

        if (dto.kind === 'OWN_TRANSFER') {
          const transfer = await tx.financialTransfer.create({ data: {
            occurredAt: plan.occurredAt, amount: plan.fromAmount, currency: plan.from.currency,
            fromAccountId: plan.from.id, toAccountId: plan.to.id,
            reference: dto.reference, notes: dto.notes, createdById: actor,
            idempotencyKey: `exchange-transfer:${key}`,
          } });
          const out = await this.finance.post(tx, {
            accountId: plan.from.id, currency: plan.from.currency, direction: 'EXPENSE', type: 'INTERNAL_TRANSFER_OUT',
            amount: plan.fromAmount, occurredAt: plan.occurredAt, description: `Transferencia propia a ${plan.to.name}`,
            createdById: actor, sourceType: 'EXCHANGE', sourceId: exchange.id, exchangeId: exchange.id,
            transferId: transfer.id, reference: dto.reference, notes: dto.notes,
            idempotencyKey: `exchange:${exchange.id}:leg:${expenseLeg.id}`,
          });
          const incoming = await this.finance.post(tx, {
            accountId: plan.to.id, currency: plan.to.currency, direction: 'INCOME', type: 'INTERNAL_TRANSFER_IN',
            amount: plan.toAmount, occurredAt: plan.occurredAt, description: `Transferencia propia desde ${plan.from.name}`,
            createdById: actor, sourceType: 'EXCHANGE', sourceId: exchange.id, exchangeId: exchange.id,
            transferId: transfer.id, reference: dto.reference, notes: dto.notes,
            idempotencyKey: `exchange:${exchange.id}:leg:${incomeLeg.id}`,
          });
          for (const [leg, movement] of [[expenseLeg, out], [incomeLeg, incoming]] as const) {
            await tx.exchangeLeg.update({ where: { id: leg.id }, data: { status: 'RELEASED', movementId: movement.id, releasedAt: new Date() } });
            await this.finance.log(tx, actor, 'EXCHANGE_LEG_RELEASED', 'ExchangeLeg', leg.id, { status: 'PENDING' }, { status: 'RELEASED', movementId: movement.id });
          }
        } else if (!dto.check) {
          await this.finance.releaseExchangeLeg(tx, exchange, expenseLeg, actor, plan.occurredAt);
          await this.finance.releaseExchangeLeg(tx, exchange, incomeLeg, actor, plan.occurredAt);
          await this.finance.postExchangeCommission(tx, exchange, actor, plan.occurredAt);
        }
        // With a check, both legs remain PENDING until the check CLEARED event releases them atomically.

        await this.finance.refreshExchangeStatus(tx, exchange.id);
        await this.finance.log(tx, actor, 'EXCHANGE_OPERATION_CREATED', 'ExchangeOperation', exchange.id, undefined, {
          kind: dto.kind, fromAmount: amountNumber(plan.fromAmount), toAmount: amountNumber(plan.toAmount),
          implicitRate: rateNumber(plan.implicitRate), feeAmount: amountNumber(plan.feeAmount),
          checkSettlement: plan.checkSettlement, counterpartyName: dto.counterpartyName || null,
        }, ip, ua);
        return await this.serialize(tx, exchange.id);
      } catch (error) {
        if (proofPath) await unlink(path.join(storage(), proofPath)).catch(() => {});
        throw error;
      }
    });
  }

  async void(id: string, dto: VoidExchangeDto, actor: string, ip?: string | null, ua?: string | null) {
    return this.finance.execute(`exchange.void:${id}`, dto, actor, async tx => {
      const exchange = await tx.exchangeOperation.findUnique({ where: { id }, include: { checks: true, legs: true } });
      if (!exchange) throw new NotFoundException('Operación cambiaria no encontrada.');
      if (exchange.status === 'VOIDED') return await this.serialize(tx, id);
      if (exchange.status !== 'CONFIRMED') throw new BadRequestException('La operación no puede anularse.');
      if (!dto.reason?.trim()) throw new BadRequestException('Indicá el motivo de la anulación.');

      for (const check of exchange.checks) {
        if (['PENDING', 'DEPOSITED'].includes(check.status)) {
          await this.finance.cancelCheckInTx(tx, check.id, actor, dto.reason.trim(), ip, ua);
        }
      }
      const movements = await tx.financialMovement.findMany({
        where: { OR: [{ exchangeId: id }, { checkId: { in: exchange.checks.map(c => c.id) } }], reversalOfId: null, reversedBy: null },
      });
      await this.finance.reverseEntries(tx, movements, actor, dto.reason.trim());
      await tx.exchangeLeg.updateMany({ where: { exchangeId: id }, data: { status: 'CANCELED', movementId: null } });
      await tx.exchangeOperation.update({ where: { id }, data: {
        status: 'VOIDED', settlementStatus: 'VOIDED', voidedAt: new Date(), voidedById: actor, voidReason: dto.reason.trim(),
      } });
      await this.finance.log(tx, actor, 'EXCHANGE_OPERATION_VOIDED', 'ExchangeOperation', id,
        { status: exchange.status, settlementStatus: exchange.settlementStatus },
        { status: 'VOIDED', settlementStatus: 'VOIDED', reason: dto.reason.trim(), reversedMovements: movements.map(m => m.id) }, ip, ua);
      return await this.serialize(tx, id);
    });
  }

  async list(query: ListExchangesQueryDto = {}) {
    const where: Prisma.ExchangeOperationWhereInput = {};
    if (query.kind) where.kind = query.kind as any;
    if (query.status) where.status = query.status as any;
    if (query.settlementStatus) where.settlementStatus = query.settlementStatus as any;
    if (query.currency) where.OR = [{ fromCurrency: query.currency }, { toCurrency: query.currency }];
    if (query.dateFrom || query.dateTo) {
      const to = query.dateTo ? date(query.dateTo) : undefined;
      if (to) to.setUTCHours(23, 59, 59, 999);
      if (to && query.dateFrom && date(query.dateFrom) > to) throw new BadRequestException('Período inválido.');
      where.occurredAt = { gte: query.dateFrom ? date(query.dateFrom) : undefined, lte: to };
    }
    if (query.q?.trim()) {
      const q = query.q.trim();
      where.AND = [{ OR: [
        { counterpartyName: { contains: q, mode: 'insensitive' } },
        { reference: { contains: q, mode: 'insensitive' } },
        { notes: { contains: q, mode: 'insensitive' } },
        { createdBy: { name: { contains: q, mode: 'insensitive' } } },
      ] }];
    }
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
    const [total, rows] = await this.prisma.$transaction([
      this.prisma.exchangeOperation.count({ where }),
      this.prisma.exchangeOperation.findMany({
        where,
        include: {
          fromAccount: { select: { id: true, name: true, type: true, currency: true } },
          toAccount: { select: { id: true, name: true, type: true, currency: true } },
          commissionAccount: { select: { id: true, name: true, currency: true } },
          createdBy: { select: { id: true, name: true } },
          voidedBy: { select: { id: true, name: true } },
          legs: { include: { account: { select: { id: true, name: true } }, check: { select: { id: true, number: true, status: true, dueDate: true } } } },
          checks: { select: { id: true, number: true, status: true, amount: true, currency: true, dueDate: true } },
        },
        orderBy: [{ occurredAt: 'desc' }, { createdAt: 'desc' }],
        take: limit, skip: (page - 1) * limit,
      }),
    ]);
    return {
      items: rows.map(e => ({
        id: e.id, occurredAt: e.occurredAt.toISOString(), kind: e.kind, status: e.status, settlementStatus: e.settlementStatus,
        fromAccount: e.fromAccount, toAccount: e.toAccount, commissionAccount: e.commissionAccount,
        fromCurrency: e.fromCurrency, toCurrency: e.toCurrency,
        fromAmount: amountNumber(e.fromAmount), toAmount: amountNumber(e.toAmount),
        implicitRate: e.kind === 'THIRD_PARTY' ? rateNumber(e.exchangeRate) : null,
        referenceRate: e.referenceRate ? rateNumber(e.referenceRate) : null,
        feeAmount: amountNumber(e.feeAmount), feeCurrency: e.commissionCurrency,
        profitability: this.profitabilityOf(e),
        counterpartyName: e.counterpartyName, reference: e.reference, notes: e.notes,
        hasProof: !!e.proofPath, proofUrl: e.proofPath ? `/api/finance/exchanges/${e.id}/proof` : null,
        createdBy: e.createdBy, voidedBy: e.voidedBy, voidedAt: e.voidedAt?.toISOString() || null, voidReason: e.voidReason,
        legs: e.legs.map(l => ({ id: l.id, direction: l.direction, accountId: l.accountId, accountName: l.account.name, currency: l.currency, amount: amountNumber(l.amount), status: l.status, checkId: l.checkId, check: l.check ? { ...l.check, dueDate: l.check.dueDate.toISOString() } : null, movementId: l.movementId, releasedAt: l.releasedAt?.toISOString() || null })),
        checks: e.checks.map(c => ({ ...c, amount: amountNumber(c.amount), dueDate: c.dueDate.toISOString() })),
      })),
      total, page, limit, totalPages: Math.max(1, Math.ceil(total / limit)),
    };
  }

  private profitabilityOf(e: any) {
    const determined = !!e.referenceRate && e.kind === 'THIRD_PARTY';
    const usdAmount = e.fromCurrency === 'USD' ? decimal(e.fromAmount) : e.toCurrency === 'USD' ? decimal(e.toAmount) : decimal(0);
    const implicitRate = decimal(e.exchangeRate);
    const spreadArs = determined && usdAmount.gt(0)
      ? amountNumber(decimal(e.referenceRate).minus(implicitRate).mul(usdAmount).mul(e.fromCurrency === 'ARS' ? 1 : -1))
      : null;
    return {
      determined, label: determined ? 'Determinada con cotización de referencia manual' : 'No determinada',
      spreadArs,
      basis: determined ? { referenceRate: rateNumber(e.referenceRate), implicitRate: rateNumber(implicitRate), usdAmount: amountNumber(usdAmount) } : null,
      commissions: {
        ARS: decimal(e.feeAmount).gt(0) && e.commissionCurrency === 'ARS' ? amountNumber(e.feeAmount) : 0,
        USD: decimal(e.feeAmount).gt(0) && e.commissionCurrency === 'USD' ? amountNumber(e.feeAmount) : 0,
      },
    };
  }

  async detail(id: string) {
    return this.prisma.$transaction(async tx => this.serialize(tx, id), { isolationLevel: 'RepeatableRead' });
  }

  private async serialize(tx: Prisma.TransactionClient, id: string) {
    const e = await tx.exchangeOperation.findUnique({
      where: { id },
      include: {
        fromAccount: { select: { id: true, name: true, type: true, currency: true } },
        toAccount: { select: { id: true, name: true, type: true, currency: true } },
        commissionAccount: { select: { id: true, name: true, type: true, currency: true } },
        createdBy: { select: { id: true, name: true } },
        voidedBy: { select: { id: true, name: true } },
        legs: { include: { account: { select: { id: true, name: true, currency: true } }, check: true, movement: { select: { id: true, type: true, direction: true, amount: true, occurredAt: true, description: true } } } },
        checks: true,
        movements: { include: { account: { select: { id: true, name: true } }, createdBy: { select: { id: true, name: true } }, reversedBy: { select: { id: true } }, reversalOf: { select: { id: true, description: true } } }, orderBy: { createdAt: 'asc' } },
      },
    });
    if (!e) throw new NotFoundException('Operación cambiaria no encontrada.');
    const legIds = e.legs.map(l => l.id);
    const checkIds = e.checks.map(c => c.id);
    const movements = await tx.financialMovement.findMany({
      where: { OR: [{ exchangeId: id }, { checkId: { in: checkIds } }, { reversalOf: { OR: [{ exchangeId: id }, { checkId: { in: checkIds } }] } }] },
      include: { account: { select: { id: true, name: true } }, createdBy: { select: { id: true, name: true } }, reversedBy: { select: { id: true } }, reversalOf: { select: { id: true, description: true } } },
      orderBy: { createdAt: 'asc' },
    });
    const audit = await tx.auditLog.findMany({
      where: { OR: [{ entityType: 'ExchangeOperation', entityId: e.id }, { entityType: 'ExchangeLeg', entityId: { in: legIds } }, { entityType: 'Check', entityId: { in: checkIds } }] },
      include: { actorUser: { select: { id: true, name: true } } },
      orderBy: { createdAt: 'asc' },
    });
    return {
      id: e.id, occurredAt: e.occurredAt.toISOString(), createdAt: e.createdAt.toISOString(),
      kind: e.kind, status: e.status, settlementStatus: e.settlementStatus,
      fromAccount: e.fromAccount, toAccount: e.toAccount, commissionAccount: e.commissionAccount,
      fromCurrency: e.fromCurrency, toCurrency: e.toCurrency,
      fromAmount: amountNumber(e.fromAmount), toAmount: amountNumber(e.toAmount),
      implicitRate: e.kind === 'THIRD_PARTY' ? rateNumber(e.exchangeRate) : null,
      referenceRate: e.referenceRate ? rateNumber(e.referenceRate) : null,
      feeAmount: amountNumber(e.feeAmount), feeCurrency: e.commissionCurrency,
      profitability: this.profitabilityOf(e),
      counterpartyName: e.counterpartyName, reference: e.reference, notes: e.notes,
      hasProof: !!e.proofPath, proofUrl: e.proofPath ? `/api/finance/exchanges/${e.id}/proof` : null,
      createdBy: e.createdBy, voidedBy: e.voidedBy,
      voidedAt: e.voidedAt?.toISOString() || null, voidReason: e.voidReason,
      legs: e.legs.map(l => ({
        id: l.id, direction: l.direction, accountId: l.accountId, account: l.account,
        currency: l.currency, amount: amountNumber(l.amount), status: l.status,
        checkId: l.checkId, check: l.check ? { id: l.check.id, number: l.check.number, status: l.check.status, amount: amountNumber(l.check.amount), currency: l.check.currency, dueDate: l.check.dueDate.toISOString() } : null,
        movementId: l.movementId, movement: l.movement ? { ...l.movement, amount: amountNumber(l.movement.amount), occurredAt: l.movement.occurredAt.toISOString() } : null,
        releasedAt: l.releasedAt?.toISOString() || null,
      })),
      checks: e.checks.map(c => ({ id: c.id, type: c.type, number: c.number, status: c.status, amount: amountNumber(c.amount), currency: c.currency, dueDate: c.dueDate.toISOString(), clearedAt: c.clearedAt?.toISOString() || null, rejectedAt: c.rejectedAt?.toISOString() || null })),
      movements: movements.map(m => ({
        id: m.id, occurredAt: m.occurredAt.toISOString(), type: m.type, direction: m.direction,
        status: m.reversedBy ? 'REVERSED' : m.status, amount: amountNumber(m.amount), currency: m.currency,
        account: m.account, description: m.description, reference: m.reference, notes: m.notes,
        createdBy: m.createdBy, reversalOf: m.reversalOf, reversal: !!m.reversedBy,
      })),
      audit: audit.map(a => ({ id: a.id, action: a.action, entityType: a.entityType, entityId: a.entityId, actor: a.actorUser, before: a.before, after: a.after, createdAt: a.createdAt.toISOString() })),
    };
  }

  async proof(id: string) {
    const exchange = await this.prisma.exchangeOperation.findUnique({ where: { id }, select: { proofPath: true } });
    if (!exchange?.proofPath) throw new NotFoundException('Comprobante no encontrado.');
    return this.finance.file(id, 'exchange');
  }
}
