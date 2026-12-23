import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { createHmac } from 'crypto';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { generateClientAccessCode } from '../../common/security/token.util';
import { CreateClientDto } from './dto/create-client.dto';
import { UpdateClientDto } from './dto/update-client.dto';
import { ListClientsQueryDto } from './dto/list-clients.dto';

const CLIENT_SELECT = {
  id: true,
  publicCode: true,
  firstName: true,
  lastName: true,
  documentType: true,
  documentNumber: true,
  phone: true,
  email: true,
  address: true,
  status: true,
  archivedAt: true,
  accessCodeActive: true,
  accessCodeVersion: true,
  accessCodeLastGeneratedAt: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.ClientSelect;

@Injectable()
export class ClientsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private hashAccessCode(code: string): string {
    const pepper = process.env.CLIENT_CODE_PEPPER || 'dev-pepper-change-me';
    return createHmac('sha256', pepper).update(code).digest('hex');
  }

  private async ensureDniAvailable(documentNumber: string, excludeId?: string) {
    const existing = await this.prisma.client.findUnique({ where: { documentNumber } });
    if (existing && existing.id !== excludeId) {
      throw new ConflictException('Ya existe un cliente registrado con ese DNI.');
    }
  }

  private async nextPublicCode(): Promise<string> {
    const count = await this.prisma.client.count();
    for (let i = 0; i < 50; i++) {
      const candidate = `CLI-${String(count + i + 1).padStart(5, '0')}`;
      const exists = await this.prisma.client.findUnique({ where: { publicCode: candidate }, select: { id: true } });
      if (!exists) return candidate;
    }
    throw new Error('No se pudo asignar un código interno único.');
  }

  async create(dto: CreateClientDto, actorId: string, ip?: string | null, ua?: string | null) {
    await this.ensureDniAvailable(dto.documentNumber);

    // Mecanismo de Etapa 2: código numérico aleatorio de 12 dígitos, único y no consecutivo.
    let code = '';
    for (let i = 0; i < 20; i++) {
      const candidate = generateClientAccessCode();
      const exists = await this.prisma.client.findFirst({
        where: { accessCodeHash: this.hashAccessCode(candidate) },
      });
      if (!exists) { code = candidate; break; }
    }
    if (!code) throw new Error('No se pudo generar un código de acceso único.');

    const publicCode = await this.nextPublicCode();
    let client;
    try {
      client = await this.prisma.client.create({
        data: {
          publicCode,
          firstName: dto.firstName.trim(),
          lastName: dto.lastName.trim(),
          documentNumber: dto.documentNumber,
          phone: dto.phone.trim(),
          address: dto.address.trim(),
          email: dto.email?.trim().toLowerCase() || null,
          accessCodeHash: this.hashAccessCode(code),
          accessCodeActive: true,
          accessCodeVersion: 1,
          accessCodeLastGeneratedAt: new Date(),
        },
        select: CLIENT_SELECT,
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw new ConflictException('Ya existe un cliente registrado con ese DNI.');
      }
      throw e;
    }

    await this.audit.log({
      actorUserId: actorId,
      actorType: 'ADMIN_USER',
      action: 'CLIENT_CREATED',
      entityType: 'Client',
      entityId: client.id,
      summary: `Cliente creado: ${client.firstName} ${client.lastName} (${client.publicCode}).`,
      after: {
        publicCode: client.publicCode,
        firstName: client.firstName,
        lastName: client.lastName,
        documentNumber: client.documentNumber,
        status: client.status,
      },
      ipAddress: ip,
      userAgent: ua,
    });

    // El código se entrega UNA sola vez y nunca se registra en logs ni auditoría.
    return { client, accessCode: code };
  }

  async update(id: string, dto: UpdateClientDto, actorId: string, ip?: string | null, ua?: string | null) {
    const existing = await this.prisma.client.findUnique({ where: { id }, select: CLIENT_SELECT });
    if (!existing) throw new NotFoundException('Cliente no encontrado.');

    if (dto.documentNumber !== undefined && dto.documentNumber !== existing.documentNumber) {
      await this.ensureDniAvailable(dto.documentNumber, id);
    }

    const data: Prisma.ClientUpdateInput = {};
    if (dto.firstName !== undefined) data.firstName = dto.firstName.trim();
    if (dto.lastName !== undefined) data.lastName = dto.lastName.trim();
    if (dto.documentNumber !== undefined) data.documentNumber = dto.documentNumber;
    if (dto.phone !== undefined) data.phone = dto.phone.trim();
    if (dto.address !== undefined) data.address = dto.address.trim();
    if (dto.email !== undefined) data.email = dto.email?.trim().toLowerCase() || null;

    let client;
    try {
      client = await this.prisma.client.update({ where: { id }, data, select: CLIENT_SELECT });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw new ConflictException('Ya existe un cliente registrado con ese DNI.');
      }
      throw e;
    }

    await this.audit.log({
      actorUserId: actorId,
      actorType: 'ADMIN_USER',
      action: 'CLIENT_UPDATED',
      entityType: 'Client',
      entityId: id,
      summary: `Datos personales actualizados: ${client.firstName} ${client.lastName} (${client.publicCode}).`,
      before: {
        firstName: existing.firstName,
        lastName: existing.lastName,
        documentNumber: existing.documentNumber,
        phone: existing.phone,
        address: existing.address,
        email: existing.email,
      },
      after: {
        firstName: client.firstName,
        lastName: client.lastName,
        documentNumber: client.documentNumber,
        phone: client.phone,
        address: client.address,
        email: client.email,
      },
      ipAddress: ip,
      userAgent: ua,
    });

    return client;
  }

  async list(query: ListClientsQueryDto) {
    const where: Prisma.ClientWhereInput = {};
    const status = query.status || 'ACTIVE';
    if (status !== 'ALL') where.status = status;

    const q = query.q?.trim();
    if (q) {
      const qDigits = q.replace(/\D/g, '');
      const or: Prisma.ClientWhereInput[] = [
        { firstName: { contains: q, mode: 'insensitive' } },
        { lastName: { contains: q, mode: 'insensitive' } },
        { phone: { contains: q, mode: 'insensitive' } },
      ];
      if (qDigits) or.push({ documentNumber: { contains: qDigits, mode: 'insensitive' } });
      where.OR = or;
    }
    if (query.firstName) where.firstName = { contains: query.firstName.trim(), mode: 'insensitive' };
    if (query.lastName) where.lastName = { contains: query.lastName.trim(), mode: 'insensitive' };
    if (query.documentNumber) {
      const docDigits = query.documentNumber.replace(/\D/g, '');
      if (docDigits) where.documentNumber = { contains: docDigits, mode: 'insensitive' };
      else where.id = ''; // Filtro de DNI sin dígitos: sin coincidencias.
    }
    if (query.phone) where.phone = { contains: query.phone.trim(), mode: 'insensitive' };

    const page = query.page || 1;
    const limit = query.limit || 10;
    const [total, items] = await this.prisma.$transaction([
      this.prisma.client.count({ where }),
      this.prisma.client.findMany({
        where,
        select: CLIENT_SELECT,
        orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

    return { items, total, page, limit, totalPages: Math.max(1, Math.ceil(total / limit)) };
  }

  async getById(id: string) {
    const client = await this.prisma.client.findUnique({ where: { id }, select: CLIENT_SELECT });
    if (!client) throw new NotFoundException('Cliente no encontrado.');

    const [sales, payments, installments] = await Promise.all([
      this.prisma.sale.findMany({
        where: { clientId: id, status: { not: 'CANCELLED' } },
        include: {
          motorcycle: {
            select: { id: true, internalCode: true, brand: true, model: true, year: true, plate: true, condition: true },
          },
        },
        orderBy: { saleDate: 'desc' },
      }),
      this.prisma.payment.findMany({
        where: { sale: { clientId: id }, status: 'CONFIRMED' },
        orderBy: { paidAt: 'desc' },
      }),
      this.prisma.saleInstallment.findMany({
        where: { sale: { clientId: id }, status: { not: 'CANCELED' } },
        include: { sale: { select: { id: true, saleNumber: true } } },
        orderBy: { dueDate: 'asc' },
      }),
    ]);

    const byCurrency: Record<string, {
      currency: string;
      totalPaid: number;
      pendingBalance: number;
      paidInstallments: number;
      pendingInstallments: number;
      overdueInstallments: number;
    }> = {};

    const bucket = (currency: string) => {
      if (!byCurrency[currency]) {
        byCurrency[currency] = {
          currency,
          totalPaid: 0,
          pendingBalance: 0,
          paidInstallments: 0,
          pendingInstallments: 0,
          overdueInstallments: 0,
        };
      }
      return byCurrency[currency];
    };

    for (const payment of payments) {
      bucket(payment.currency).totalPaid = Number(
        new Prisma.Decimal(bucket(payment.currency).totalPaid).plus(payment.amount).toFixed(2),
      );
    }

    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const upcoming: Array<{
      id: string;
      saleNumber: string;
      number: number;
      dueDate: Date;
      amount: number;
      currency: string;
      status: string;
    }> = [];

    for (const inst of installments) {
      const entry = bucket(inst.currency);
      const remaining = new Prisma.Decimal(inst.totalAmount).minus(inst.paidAmount);
      const isPaid = inst.status === 'PAID' || remaining.lte(0);
      if (isPaid) {
        entry.paidInstallments += 1;
        continue;
      }
      entry.pendingInstallments += 1;
      entry.pendingBalance = Number(new Prisma.Decimal(entry.pendingBalance).plus(remaining).toFixed(2));
      const isOverdue = inst.status === 'OVERDUE' || inst.dueDate < todayStart;
      if (isOverdue) entry.overdueInstallments += 1;
      if (inst.dueDate >= todayStart) {
        upcoming.push({
          id: inst.id,
          saleNumber: inst.sale.saleNumber,
          number: inst.number,
          dueDate: inst.dueDate,
          amount: Number(remaining.toFixed(2)),
          currency: inst.currency,
          status: inst.status,
        });
      }
    }

    // Saldo pendiente real por venta (cubre contado parcial y anticipo no cobrado en financiadas).
    // Reemplaza el acumulado por cuotas para evitar omisiones: saldo = precio final - cobrado confirmado.
    const pendingByCurrency: Record<string, Prisma.Decimal> = {};
    for (const sale of sales) {
      const paid = payments
        .filter((p: any) => p.saleId === sale.id && p.status === 'CONFIRMED')
        .reduce((acc: Prisma.Decimal, p: any) => acc.plus(p.amount), new Prisma.Decimal(0));
      const remaining = Prisma.Decimal.max(new Prisma.Decimal(sale.finalPrice).minus(paid), new Prisma.Decimal(0));
      if (remaining.gt(0)) {
        pendingByCurrency[sale.currency] = (pendingByCurrency[sale.currency] || new Prisma.Decimal(0)).plus(remaining);
      }
    }
    for (const [currency, amount] of Object.entries(pendingByCurrency)) {
      bucket(currency).pendingBalance = Number(amount.toFixed(2));
    }

    upcoming.sort((a, b) => a.dueDate.getTime() - b.dueDate.getTime());

    const operations = [
      ...sales.map((s) => ({
        kind: 'SALE' as const,
        id: s.id,
        number: s.saleNumber,
        date: s.saleDate,
        currency: s.currency,
        amount: Number(s.finalPrice),
        status: s.status,
        description: s.motorcycle
          ? `${s.motorcycle.brand} ${s.motorcycle.model}${s.motorcycle.plate ? ` · ${s.motorcycle.plate}` : ''}`
          : 'Venta',
      })),
      ...payments.map((p) => ({
        kind: 'PAYMENT' as const,
        id: p.id,
        number: p.receiptNumber,
        date: p.paidAt,
        currency: p.currency,
        amount: Number(p.amount),
        status: p.status,
        description: 'Pago registrado',
      })),
    ].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

    return {
      client,
      financialDataAvailable: sales.length > 0 || payments.length > 0 || installments.length > 0,
      financialModulesPending: true,
      totalsByCurrency: Object.values(byCurrency),
      motorcycles: sales.map((s) => ({
        saleId: s.id,
        saleNumber: s.saleNumber,
        saleDate: s.saleDate,
        finalPrice: Number(s.finalPrice),
        currency: s.currency,
        saleStatus: s.status,
        motorcycle: s.motorcycle,
      })),
      operations,
      nextDueDates: upcoming.slice(0, 5),
    };
  }

  async archive(id: string, actorId: string, ip?: string | null, ua?: string | null) {
    const client = await this.prisma.client.findUnique({ where: { id }, select: CLIENT_SELECT });
    if (!client) throw new NotFoundException('Cliente no encontrado.');
    if (client.status === 'INACTIVE') throw new BadRequestException('El cliente ya se encuentra archivado.');

    const now = new Date();
    await this.prisma.$transaction([
      this.prisma.client.update({
        where: { id },
        data: {
          status: 'INACTIVE',
          archivedAt: now,
          accessCodeActive: false,
          accessCodeHash: null,
          accessCodeFailedAttempts: 0,
          accessCodeLockedUntil: null,
        },
      }),
      this.prisma.clientSession.updateMany({
        where: { clientId: id, revokedAt: null },
        data: { revokedAt: now },
      }),
    ]);

    await this.audit.log({
      actorUserId: actorId,
      actorType: 'ADMIN_USER',
      action: 'CLIENT_ARCHIVED',
      entityType: 'Client',
      entityId: id,
      summary: `Cliente archivado sin eliminar su historial: ${client.firstName} ${client.lastName} (${client.publicCode}).`,
      before: { status: client.status, accessCodeActive: client.accessCodeActive },
      after: { status: 'INACTIVE', archivedAt: now.toISOString(), accessCodeActive: false },
      ipAddress: ip,
      userAgent: ua,
    });

    return { ok: true, status: 'INACTIVE' };
  }

  async restore(id: string, actorId: string, ip?: string | null, ua?: string | null) {
    const client = await this.prisma.client.findUnique({ where: { id }, select: CLIENT_SELECT });
    if (!client) throw new NotFoundException('Cliente no encontrado.');
    if (client.status === 'ACTIVE') throw new BadRequestException('El cliente ya se encuentra activo.');

    const updated = await this.prisma.client.update({
      where: { id },
      data: { status: 'ACTIVE', archivedAt: null },
      select: CLIENT_SELECT,
    });

    await this.audit.log({
      actorUserId: actorId,
      actorType: 'ADMIN_USER',
      action: 'CLIENT_REACTIVATED',
      entityType: 'Client',
      entityId: id,
      summary: `Cliente reactivado: ${client.firstName} ${client.lastName} (${client.publicCode}). Debe regenerarse el código de acceso si desea habilitar el portal.`,
      before: { status: client.status },
      after: { status: 'ACTIVE' },
      ipAddress: ip,
      userAgent: ua,
    });

    return updated;
  }

  async revokeAccess(clientId: string, actorId: string, ip?: string | null, ua?: string | null) {
    const client = await this.prisma.client.findUnique({ where: { id: clientId } });
    if (!client) throw new NotFoundException('Cliente no encontrado.');
    await this.prisma.$transaction([
      this.prisma.client.update({
        where: { id: clientId },
        data: { accessCodeActive: false, accessCodeHash: null, accessCodeFailedAttempts: 0, accessCodeLockedUntil: null },
      }),
      this.prisma.clientSession.updateMany({ where: { clientId, revokedAt: null }, data: { revokedAt: new Date() } }),
    ]);
    await this.audit.log({
      actorUserId: actorId,
      actorType: 'ADMIN_USER',
      action: 'CLIENT_ACCESS_CODE_REVOKED',
      entityType: 'Client',
      entityId: clientId,
      summary: 'Acceso al portal revocado y sesiones cerradas.',
      before: { accessCodeActive: client.accessCodeActive },
      after: { accessCodeActive: false },
      ipAddress: ip,
      userAgent: ua,
    });
    return { ok: true };
  }
}
