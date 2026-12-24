import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { CreateSupplierDto } from './dto/create-supplier.dto';
import { UpdateSupplierDto } from './dto/update-supplier.dto';
import { ListSuppliersQueryDto } from './dto/list-suppliers.dto';

const SUPPLIER_SELECT = {
  id: true,
  name: true,
  cuit: true,
  phone: true,
  address: true,
  email: true,
  contactName: true,
  notes: true,
  isActive: true,
  archivedAt: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.SupplierSelect;

@Injectable()
export class SuppliersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private async ensureCuitAvailable(cuit: string | undefined, excludeId?: string) {
    if (!cuit) return;
    const existing = await this.prisma.supplier.findFirst({ where: { cuit } });
    if (existing && existing.id !== excludeId) {
      throw new ConflictException('Ya existe un proveedor registrado con ese CUIT.');
    }
  }

  async create(dto: CreateSupplierDto, actorId: string, ip?: string | null, ua?: string | null) {
    await this.ensureCuitAvailable(dto.cuit);
    const supplier = await this.prisma.supplier.create({
      data: {
        name: dto.name.trim(),
        cuit: dto.cuit || null,
        phone: dto.phone.trim(),
        address: dto.address?.trim() || null,
        email: dto.email?.trim().toLowerCase() || null,
        contactName: dto.contactName?.trim() || null,
        notes: dto.notes?.trim() || null,
        isActive: true,
      },
      select: SUPPLIER_SELECT,
    });

    await this.audit.log({
      actorUserId: actorId,
      actorType: 'ADMIN_USER',
      action: 'SUPPLIER_CREATED',
      entityType: 'Supplier',
      entityId: supplier.id,
      summary: `Proveedor creado: ${supplier.name}.`,
      after: { name: supplier.name, cuit: supplier.cuit, phone: supplier.phone, isActive: supplier.isActive },
      ipAddress: ip,
      userAgent: ua,
    });

    return supplier;
  }

  async update(id: string, dto: UpdateSupplierDto, actorId: string, ip?: string | null, ua?: string | null) {
    const existing = await this.prisma.supplier.findUnique({ where: { id }, select: SUPPLIER_SELECT });
    if (!existing) throw new NotFoundException('Proveedor no encontrado.');
    if (dto.cuit !== undefined && dto.cuit !== existing.cuit) {
      await this.ensureCuitAvailable(dto.cuit, id);
    }

    const data: Prisma.SupplierUpdateInput = {};
    if (dto.name !== undefined) data.name = dto.name.trim();
    if (dto.cuit !== undefined) data.cuit = dto.cuit || null;
    if (dto.phone !== undefined) data.phone = dto.phone.trim();
    if (dto.address !== undefined) data.address = dto.address?.trim() || null;
    if (dto.email !== undefined) data.email = dto.email?.trim().toLowerCase() || null;
    if (dto.contactName !== undefined) data.contactName = dto.contactName?.trim() || null;
    if (dto.notes !== undefined) data.notes = dto.notes?.trim() || null;

    const supplier = await this.prisma.supplier.update({ where: { id }, data, select: SUPPLIER_SELECT });

    await this.audit.log({
      actorUserId: actorId,
      actorType: 'ADMIN_USER',
      action: 'SUPPLIER_UPDATED',
      entityType: 'Supplier',
      entityId: id,
      summary: `Proveedor actualizado: ${supplier.name}.`,
      before: {
        name: existing.name, cuit: existing.cuit, phone: existing.phone,
        address: existing.address, email: existing.email,
        contactName: existing.contactName, notes: existing.notes,
      },
      after: {
        name: supplier.name, cuit: supplier.cuit, phone: supplier.phone,
        address: supplier.address, email: supplier.email,
        contactName: supplier.contactName, notes: supplier.notes,
      },
      ipAddress: ip,
      userAgent: ua,
    });

    return supplier;
  }

  async list(query: ListSuppliersQueryDto) {
    const where: Prisma.SupplierWhereInput = {};
    const status = query.status || 'ACTIVE';
    if (status !== 'ALL') where.isActive = status === 'ACTIVE';

    const q = query.q?.trim();
    if (q) {
      const qDigits = q.replace(/\D/g, '');
      const or: Prisma.SupplierWhereInput[] = [
        { name: { contains: q, mode: 'insensitive' } },
        { phone: { contains: q, mode: 'insensitive' } },
        { email: { contains: q, mode: 'insensitive' } },
        { contactName: { contains: q, mode: 'insensitive' } },
      ];
      if (qDigits) or.push({ cuit: { contains: qDigits, mode: 'insensitive' } });
      where.OR = or;
    }

    const page = query.page || 1;
    const limit = query.limit || 10;
    const [total, items] = await this.prisma.$transaction([
      this.prisma.supplier.count({ where }),
      this.prisma.supplier.findMany({
        where,
        select: SUPPLIER_SELECT,
        orderBy: [{ name: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

    return { items, total, page, limit, totalPages: Math.max(1, Math.ceil(total / limit)) };
  }

  /**
   * Ficha del proveedor. Las relaciones con Purchase / AccountPayable están listas
   * y se calculan a partir de registros reales; los pagos a proveedores y movimientos
   * de caja se incorporarán en etapas posteriores (sin lógica financiera aún).
   */
  async getById(id: string) {
    const supplier = await this.prisma.supplier.findUnique({ where: { id }, select: SUPPLIER_SELECT });
    if (!supplier) throw new NotFoundException('Proveedor no encontrado.');

    const [purchases, payables] = await Promise.all([
      this.prisma.purchase.findMany({
        where: { supplierId: id },
        include: {
          motorcycle: {
            select: { id: true, internalCode: true, brand: true, model: true, year: true, plate: true },
          },
        },
        orderBy: { purchaseDate: 'desc' },
      }),
      this.prisma.accountPayable.findMany({
        where: { supplierId: id, status: { not: 'CANCELED' } },
        orderBy: { dueDate: 'asc' },
      }),
    ]);

    const payments = await this.prisma.financialMovement.findMany({ where: { payableId: { in: payables.map(p => p.id) }, direction: 'EXPENSE', reversalOfId: null, reversedBy: null }, include: { account: { select: { name: true } } }, orderBy: { occurredAt: 'desc' } });

    const totalsByCurrency: Record<string, { currency: string; totalPurchases: number; pendingDebt: number }> = {};
    const bucket = (currency: string) => {
      if (!totalsByCurrency[currency]) {
        totalsByCurrency[currency] = { currency, totalPurchases: 0, pendingDebt: 0 };
      }
      return totalsByCurrency[currency];
    };

    for (const purchase of purchases) {
      const entry = bucket(purchase.currency);
      entry.totalPurchases = Number(new Prisma.Decimal(entry.totalPurchases).plus(purchase.totalAmount).toFixed(2));
    }

    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);

    const nextDueDates: Array<{
      id: string;
      description: string;
      dueDate: Date;
      amount: number;
      currency: string;
      status: string;
    }> = [];

    for (const payable of payables) {
      const remaining = new Prisma.Decimal(payable.totalAmount).minus(payable.paidAmount);
      if (remaining.lte(0)) continue;
      const entry = bucket(payable.currency);
      entry.pendingDebt = Number(new Prisma.Decimal(entry.pendingDebt).plus(remaining).toFixed(2));
      if (payable.dueDate && payable.dueDate >= todayStart) {
        nextDueDates.push({
          id: payable.id,
          description: payable.description,
          dueDate: payable.dueDate,
          amount: Number(remaining.toFixed(2)),
          currency: payable.currency,
          status: payable.status,
        });
      }
    }
    nextDueDates.sort((a, b) => a.dueDate.getTime() - b.dueDate.getTime());

    return {
      supplier,
      financialModulePending: false,
      totalPaidByCurrency: ['ARS', 'USD'].map(currency => ({ currency, amount: Number(payables.filter(p => p.currency === currency).reduce((sum, p) => sum.plus(p.paidAmount), new Prisma.Decimal(0)).toFixed(2)) })),
      totalsByCurrency: Object.values(totalsByCurrency),
      motorcyclesPurchased: purchases.map((p) => ({
        purchaseId: p.id,
        purchaseDate: p.purchaseDate,
        totalAmount: Number(p.totalAmount),
        currency: p.currency,
        description: p.description,
        motorcycle: p.motorcycle,
      })),
      paymentsMade: payments.map(p => ({ id: p.id, amount: Number(p.amount), currency: p.currency, paidAt: p.occurredAt, description: p.description, accountName: p.account.name })),
      nextDueDates: nextDueDates.slice(0, 5),
    };
  }

  async archive(id: string, actorId: string, ip?: string | null, ua?: string | null) {
    const supplier = await this.prisma.supplier.findUnique({ where: { id }, select: SUPPLIER_SELECT });
    if (!supplier) throw new NotFoundException('Proveedor no encontrado.');
    if (!supplier.isActive) throw new BadRequestException('El proveedor ya se encuentra archivado.');

    const updated = await this.prisma.supplier.update({
      where: { id },
      data: { isActive: false, archivedAt: new Date() },
      select: SUPPLIER_SELECT,
    });

    await this.audit.log({
      actorUserId: actorId,
      actorType: 'ADMIN_USER',
      action: 'SUPPLIER_ARCHIVED',
      entityType: 'Supplier',
      entityId: id,
      summary: `Proveedor archivado sin eliminar su historial: ${supplier.name}.`,
      before: { isActive: true },
      after: { isActive: false, archivedAt: updated.archivedAt?.toISOString() ?? null },
      ipAddress: ip,
      userAgent: ua,
    });

    return { ok: true, isActive: false };
  }

  async restore(id: string, actorId: string, ip?: string | null, ua?: string | null) {
    const supplier = await this.prisma.supplier.findUnique({ where: { id }, select: SUPPLIER_SELECT });
    if (!supplier) throw new NotFoundException('Proveedor no encontrado.');
    if (supplier.isActive) throw new BadRequestException('El proveedor ya se encuentra activo.');

    const updated = await this.prisma.supplier.update({
      where: { id },
      data: { isActive: true, archivedAt: null },
      select: SUPPLIER_SELECT,
    });

    await this.audit.log({
      actorUserId: actorId,
      actorType: 'ADMIN_USER',
      action: 'SUPPLIER_REACTIVATED',
      entityType: 'Supplier',
      entityId: id,
      summary: `Proveedor reactivado: ${supplier.name}.`,
      before: { isActive: false },
      after: { isActive: true },
      ipAddress: ip,
      userAgent: ua,
    });

    return updated;
  }
}
