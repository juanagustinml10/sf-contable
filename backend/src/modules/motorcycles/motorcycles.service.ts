import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuditAction, Currency, Prisma } from '@prisma/client';
import { randomBytes } from 'crypto';
import { mkdir, readFile, unlink, writeFile } from 'fs/promises';
import path from 'path';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { CreateMotorcycleDto } from './dto/create-motorcycle.dto';
import { UpdateMotorcycleDto } from './dto/update-motorcycle.dto';
import { ListMotorcyclesQueryDto } from './dto/list-motorcycles.dto';

const MOTORCYCLE_SELECT = {
  id: true,
  internalCode: true,
  brand: true,
  model: true,
  year: true,
  color: true,
  displacement: true,
  plate: true,
  chassisNumber: true,
  engineNumber: true,
  condition: true,
  status: true,
  purchasePrice: true,
  salePrice: true,
  currency: true,
  entryDate: true,
  purchaseDate: true,
  supplierId: true,
  photoPath: true,
  notes: true,
  archivedAt: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.MotorcycleSelect;

const PHOTO_DIR = path.resolve(process.cwd(), 'storage', 'motorcycles');
const MAX_PHOTO_BYTES = 2 * 1024 * 1024;

function serializeMotorcycle(row: {
  id: string;
  internalCode: string;
  brand: string;
  model: string;
  year: number | null;
  color: string | null;
  displacement: string | null;
  plate: string | null;
  chassisNumber: string | null;
  engineNumber: string | null;
  condition: string;
  status: string;
  purchasePrice: Prisma.Decimal | null;
  salePrice: Prisma.Decimal;
  currency: Currency;
  entryDate: Date;
  purchaseDate: Date | null;
  supplierId: string | null;
  photoPath: string | null;
  notes: string | null;
  archivedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  supplier?: { id: string; name: string } | null;
}) {
  return {
    ...row,
    purchasePrice: row.purchasePrice === null ? null : Number(row.purchasePrice.toFixed(2)),
    salePrice: Number(row.salePrice.toFixed(2)),
    hasPhoto: Boolean(row.photoPath),
    photoPath: undefined,
    photoUrl: row.photoPath ? `/motorcycles/${row.id}/photo` : null,
  };
}

@Injectable()
export class MotorcyclesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private async savePhoto(motorcycleId: string, photoData: string): Promise<string> {
    if (photoData.length > MAX_PHOTO_BYTES * 1.4) {
      throw new BadRequestException('La fotograf�?a es demasiado grande (mǭximo 2 MB).');
    }
    const match = /^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=\r\n]+)$/.exec(photoData);
    if (!match) throw new BadRequestException('Formato de fotograf�?a no vǭlido.');
    const ext = match[1] === 'jpeg' ? 'jpg' : match[1];
    const buffer = Buffer.from(match[2].replace(/\r?\n/g, ''), 'base64');
    if (buffer.length === 0 || buffer.length > MAX_PHOTO_BYTES) {
      throw new BadRequestException('La fotograf�?a es demasiado grande o estǭ vac�?a.');
    }
    const png = buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    const jpeg = buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    const webp = buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP';
    const valid = (ext === 'png' && png) || (ext === 'jpg' && jpeg) || (ext === 'webp' && webp);
    if (!valid) throw new BadRequestException('El contenido del archivo no corresponde a una imagen vǭlida.');

    await mkdir(PHOTO_DIR, { recursive: true });
    const fileName = `${motorcycleId}-${randomBytes(6).toString('hex')}.${ext}`;
    await writeFile(path.join(PHOTO_DIR, fileName), buffer, { mode: 0o600 });
    return fileName;
  }

  private async removePhoto(photoPath: string | null) {
    if (!photoPath) return;
    const safe = path.basename(photoPath);
    // Solo se eliminan archivos generados por la aplicaciǭn dentro de PHOTO_DIR.
    if (!/^[0-9a-f-]{36}-[0-9a-f]{12}\.(jpg|png|webp)$/i.test(safe)) return;
    await unlink(path.join(PHOTO_DIR, safe)).catch(() => undefined);
  }

  async getPhoto(id: string): Promise<{ buffer: Buffer; mime: string }> {
    const motorcycle = await this.prisma.motorcycle.findUnique({
      where: { id },
      select: { photoPath: true },
    });
    if (!motorcycle || !motorcycle.photoPath) throw new NotFoundException('Fotograf�?a no disponible.');
    const fullPath = path.join(PHOTO_DIR, path.basename(motorcycle.photoPath));
    if (!fullPath.startsWith(PHOTO_DIR + path.sep)) throw new NotFoundException('Fotograf�?a no disponible.');
    try {
      const buffer = await readFile(fullPath);
      const ext = path.extname(fullPath).toLowerCase();
      const mime = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
      return { buffer, mime };
    } catch {
      throw new NotFoundException('Fotograf�?a no disponible.');
    }
  }

  private async ensureSupplierExists(supplierId?: string | null) {
    if (!supplierId) return;
    const supplier = await this.prisma.supplier.findUnique({ where: { id: supplierId }, select: { id: true } });
    if (!supplier) throw new BadRequestException('El proveedor seleccionado no existe.');
  }

  private async nextInternalCode(): Promise<string> {
    const count = await this.prisma.motorcycle.count();
    for (let i = 0; i < 200; i++) {
      const candidate = `MOT-${String(count + i + 1).padStart(5, '0')}`;
      const exists = await this.prisma.motorcycle.findUnique({ where: { internalCode: candidate }, select: { id: true } });
      if (!exists) return candidate;
    }
    throw new Error('No se pudo asignar un cǭdigo interno ǧnico.');
  }

  private handleUniqueError(e: unknown): never {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
      const target = Array.isArray(e.meta?.target) ? e.meta.target.join(',') : String(e.meta?.target || '');
      if (target.includes('chassisNumber')) throw new ConflictException('Ya existe una moto con ese nǧmero de chasis.');
      if (target.includes('engineNumber')) throw new ConflictException('Ya existe una moto con ese nǧmero de motor.');
      if (target.includes('plate')) throw new ConflictException('Ya existe una moto con esa patente.');
      throw new ConflictException('Ya existe una moto con ese identificador ǧnico.');
    }
    throw e;
  }

  async create(dto: CreateMotorcycleDto, actorId: string, ip?: string | null, ua?: string | null) {
    await this.ensureSupplierExists(dto.supplierId);
    const internalCode = await this.nextInternalCode();
    const photoPath = dto.photoData ? await this.savePhoto(internalCode, dto.photoData) : null;

    let motorcycle;
    try {
      motorcycle = await this.prisma.motorcycle.create({
        data: {
          internalCode,
          brand: dto.brand.trim(),
          model: dto.model.trim(),
          year: dto.year ?? null,
          color: dto.color ?? null,
          displacement: dto.displacement ?? null,
          chassisNumber: dto.chassisNumber ?? null,
          engineNumber: dto.engineNumber ?? null,
          supplierId: dto.supplierId ?? null,
          entryDate: dto.entryDate ? new Date(`${dto.entryDate}T00:00:00.000Z`) : new Date(),
          purchasePrice: dto.purchasePrice ? new Prisma.Decimal(dto.purchasePrice) : null,
          salePrice: new Prisma.Decimal(dto.salePrice),
          currency: dto.currency,
          notes: dto.notes ?? null,
          photoPath,
          status: 'AVAILABLE',
          condition: 'NEW',
        },
        select: { ...MOTORCYCLE_SELECT, supplier: { select: { id: true, name: true } } },
      });
    } catch (e) {
      await this.removePhoto(photoPath);
      this.handleUniqueError(e);
    }

    await this.audit.log({
      actorUserId: actorId,
      actorType: 'ADMIN_USER',
      action: 'MOTORCYCLE_CREATED',
      entityType: 'Motorcycle',
      entityId: motorcycle.id,
      summary: `Moto ingresada: ${motorcycle.brand} ${motorcycle.model} (${motorcycle.internalCode}). Sin movimientos financieros.`,
      after: {
        internalCode: motorcycle.internalCode,
        brand: motorcycle.brand,
        model: motorcycle.model,
        status: motorcycle.status,
        currency: motorcycle.currency,
        salePrice: motorcycle.salePrice.toString(),
        purchasePriceKnown: motorcycle.purchasePrice !== null,
        supplierId: motorcycle.supplierId,
      },
      ipAddress: ip,
      userAgent: ua,
    });

    return serializeMotorcycle(motorcycle);
  }

  async update(id: string, dto: UpdateMotorcycleDto, actorId: string, ip?: string | null, ua?: string | null) {
    const existing = await this.prisma.motorcycle.findUnique({ where: { id }, select: MOTORCYCLE_SELECT });
    if (!existing) throw new NotFoundException('Moto no encontrada.');
    if (existing.status === 'SOLD' || existing.status === 'INACTIVE') {
      throw new BadRequestException('No se puede editar una moto vendida o archivada.');
    }
    await this.ensureSupplierExists(dto.supplierId);

    const data: Prisma.MotorcycleUpdateInput = {};
    if (dto.brand !== undefined) data.brand = dto.brand.trim();
    if (dto.model !== undefined) data.model = dto.model.trim();
    if (dto.year !== undefined) data.year = dto.year;
    if (dto.color !== undefined) data.color = dto.color;
    if (dto.displacement !== undefined) data.displacement = dto.displacement;
    if (dto.chassisNumber !== undefined) data.chassisNumber = dto.chassisNumber;
    if (dto.engineNumber !== undefined) data.engineNumber = dto.engineNumber;
    if (dto.supplierId !== undefined) {
      data.supplier = dto.supplierId ? { connect: { id: dto.supplierId } } : { disconnect: true };
    }
    if (dto.entryDate !== undefined) data.entryDate = new Date(`${dto.entryDate}T00:00:00.000Z`);
    if (dto.purchasePrice !== undefined) {
      data.purchasePrice = dto.purchasePrice === null || dto.purchasePrice === '' ? null : new Prisma.Decimal(dto.purchasePrice);
    }
    if (dto.salePrice !== undefined) data.salePrice = new Prisma.Decimal(dto.salePrice);
    if (dto.currency !== undefined) data.currency = dto.currency;
    if (dto.notes !== undefined) data.notes = dto.notes;

    let newPhotoPath: string | null = null;
    if (dto.photoData !== undefined) {
      newPhotoPath = dto.photoData ? await this.savePhoto(id, dto.photoData) : null;
      data.photoPath = newPhotoPath;
    }

    let motorcycle;
    try {
      motorcycle = await this.prisma.motorcycle.update({
        where: { id },
        data,
        select: { ...MOTORCYCLE_SELECT, supplier: { select: { id: true, name: true } } },
      });
    } catch (e) {
      if (newPhotoPath) await this.removePhoto(newPhotoPath);
      this.handleUniqueError(e);
    }
    if (dto.photoData !== undefined && existing.photoPath) await this.removePhoto(existing.photoPath);

    await this.audit.log({
      actorUserId: actorId,
      actorType: 'ADMIN_USER',
      action: 'MOTORCYCLE_UPDATED',
      entityType: 'Motorcycle',
      entityId: id,
      summary: `Datos y/o precios de referencia actualizados: ${motorcycle.brand} ${motorcycle.model} (${motorcycle.internalCode}).`,
      before: {
        brand: existing.brand,
        model: existing.model,
        year: existing.year,
        color: existing.color,
        displacement: existing.displacement,
        chassisNumber: existing.chassisNumber,
        engineNumber: existing.engineNumber,
        supplierId: existing.supplierId,
        entryDate: existing.entryDate.toISOString(),
        purchasePrice: existing.purchasePrice?.toString() ?? null,
        salePrice: existing.salePrice.toString(),
        currency: existing.currency,
        notes: existing.notes,
        photoChanged: false,
      },
      after: {
        brand: motorcycle.brand,
        model: motorcycle.model,
        year: motorcycle.year,
        color: motorcycle.color,
        displacement: motorcycle.displacement,
        chassisNumber: motorcycle.chassisNumber,
        engineNumber: motorcycle.engineNumber,
        supplierId: motorcycle.supplierId,
        entryDate: motorcycle.entryDate.toISOString(),
        purchasePrice: motorcycle.purchasePrice?.toString() ?? null,
        salePrice: motorcycle.salePrice.toString(),
        currency: motorcycle.currency,
        notes: motorcycle.notes,
        photoChanged: dto.photoData !== undefined,
      },
      ipAddress: ip,
      userAgent: ua,
    });

    return serializeMotorcycle(motorcycle);
  }

  async list(query: ListMotorcyclesQueryDto) {
    const where: Prisma.MotorcycleWhereInput = {};
    const status = query.status || 'ACTIVE';
    if (status === 'ACTIVE') where.status = { not: 'INACTIVE' };
    else if (status !== 'ALL') where.status = status;

    if (query.supplierId) where.supplierId = query.supplierId;

    const q = query.q?.trim();
    if (q) {
      where.OR = [
        { internalCode: { contains: q, mode: 'insensitive' } },
        { brand: { contains: q, mode: 'insensitive' } },
        { model: { contains: q, mode: 'insensitive' } },
        { chassisNumber: { contains: q, mode: 'insensitive' } },
        { engineNumber: { contains: q, mode: 'insensitive' } },
        { color: { contains: q, mode: 'insensitive' } },
      ];
    }

    const page = query.page || 1;
    const limit = query.limit || 10;

    const [total, items] = await this.prisma.$transaction([
      this.prisma.motorcycle.count({ where }),
      this.prisma.motorcycle.findMany({
        where,
        select: { ...MOTORCYCLE_SELECT, supplier: { select: { id: true, name: true } } },
        orderBy: [{ createdAt: 'desc' }, { internalCode: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

    const [statusGroups, capitalGroups, unknownCost, archivedCount] = await Promise.all([
      this.prisma.motorcycle.groupBy({ by: ['status'], where: { status: { not: 'INACTIVE' } }, _count: { _all: true } }),
      this.prisma.motorcycle.groupBy({
        by: ['currency'],
        where: { status: 'AVAILABLE', purchasePrice: { not: null } },
        _sum: { purchasePrice: true },
      }),
      this.prisma.motorcycle.count({ where: { status: 'AVAILABLE', purchasePrice: null } }),
      this.prisma.motorcycle.count({ where: { status: 'INACTIVE' } }),
    ]);

    const byStatus = Object.fromEntries(statusGroups.map((g) => [g.status, g._count?._all ?? 0]));
    const stats = {
      available: byStatus.AVAILABLE || 0,
      reserved: byStatus.RESERVED || 0,
      sold: byStatus.SOLD || 0,
      archived: archivedCount,
      knownCapitalByCurrency: capitalGroups.map((g) => ({
        currency: g.currency,
        amount: Number((g._sum?.purchasePrice ?? new Prisma.Decimal(0)).toFixed(2)),
      })),
      availableWithUnknownCost: unknownCost,
    };

    return {
      items: items.map(serializeMotorcycle),
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
      stats,
    };
  }

  async getById(id: string) {
    const motorcycle = await this.prisma.motorcycle.findUnique({
      where: { id },
      select: { ...MOTORCYCLE_SELECT, supplier: { select: { id: true, name: true } } },
    });
    if (!motorcycle) throw new NotFoundException('Moto no encontrada.');

    const [history, purchases, movements] = await Promise.all([
      this.prisma.auditLog.findMany({
        where: { entityType: 'Motorcycle', entityId: id },
        orderBy: { createdAt: 'desc' },
        take: 50,
        select: {
          id: true,
          action: true,
          summary: true,
          createdAt: true,
          actorUser: { select: { name: true } },
        },
      }),
      this.prisma.purchase.findMany({
        where: { motorcycleId: id },
        orderBy: { purchaseDate: 'desc' },
      }).catch(() => [] as any[]),
      this.prisma.financialMovement.findMany({
        where: { motorcycleId: id },
        orderBy: { occurredAt: 'desc' },
      }).catch(() => [] as any[]),
    ]);

    // Ganancia bruta estimada sǭlo si se conoce el costo y ambas cifras estǭn en la misma moneda.
    const estimatedGrossProfit =
      motorcycle.purchasePrice !== null && motorcycle.currency
        ? {
            amount: Number(motorcycle.salePrice.minus(motorcycle.purchasePrice).toFixed(2)),
            currency: motorcycle.currency,
            comparable: true,
            notes: 'Precio de referencia menos costo de adquisiciǭn conocido; sin gastos adicionales ni impuestos.',
          }
        : null;

    return {
      motorcycle: serializeMotorcycle(motorcycle),
      estimatedGrossProfit,
      additionalExpenses: [], // Se implementarǭ junto con compras/gastos en etapas posteriores.
      purchases: purchases.map((p) => ({
        id: p.id,
        description: p.description,
        totalAmount: Number(p.totalAmount),
        currency: p.currency,
        purchaseDate: p.purchaseDate,
        status: p.status,
      })),
      financialMovements: movements.map((m) => ({
        id: m.id,
        type: m.type,
        direction: m.direction,
        amount: Number(m.amount),
        currency: m.currency,
        occurredAt: m.occurredAt,
        status: m.status,
      })),
      saleRelationReady: true,
      history: history.map((h) => ({
        id: h.id,
        action: h.action,
        summary: h.summary,
        createdAt: h.createdAt,
        actorName: h.actorUser?.name ?? 'Sistema',
      })),
    };
  }

  async reserve(id: string, actorId: string, ip?: string | null, ua?: string | null) {
    const existing = await this.prisma.motorcycle.findUnique({ where: { id }, select: MOTORCYCLE_SELECT });
    if (!existing) throw new NotFoundException('Moto no encontrada.');
    if (existing.status !== 'AVAILABLE') {
      throw new BadRequestException('Solo se puede reservar una moto disponible.');
    }
    const motorcycle = await this.prisma.motorcycle.update({
      where: { id },
      data: { status: 'RESERVED' },
      select: { ...MOTORCYCLE_SELECT, supplier: { select: { id: true, name: true } } },
    });
    await this.audit.log({
      actorUserId: actorId,
      actorType: 'ADMIN_USER',
      action: 'MOTORCYCLE_RESERVED',
      entityType: 'Motorcycle',
      entityId: id,
      summary: `Moto reservada: ${motorcycle.brand} ${motorcycle.model} (${motorcycle.internalCode}).`,
      before: { status: existing.status },
      after: { status: motorcycle.status },
      ipAddress: ip,
      userAgent: ua,
    });
    return serializeMotorcycle(motorcycle);
  }

  async releaseReservation(id: string, actorId: string, ip?: string | null, ua?: string | null) {
    const existing = await this.prisma.motorcycle.findUnique({ where: { id }, select: MOTORCYCLE_SELECT });
    if (!existing) throw new NotFoundException('Moto no encontrada.');
    if (existing.status !== 'RESERVED') {
      throw new BadRequestException('La moto no se encuentra reservada.');
    }
    const motorcycle = await this.prisma.motorcycle.update({
      where: { id },
      data: { status: 'AVAILABLE' },
      select: { ...MOTORCYCLE_SELECT, supplier: { select: { id: true, name: true } } },
    });
    await this.audit.log({
      actorUserId: actorId,
      actorType: 'ADMIN_USER',
      action: 'MOTORCYCLE_RESERVATION_RELEASED',
      entityType: 'Motorcycle',
      entityId: id,
      summary: `Reserva liberada: ${motorcycle.brand} ${motorcycle.model} (${motorcycle.internalCode}).`,
      before: { status: existing.status },
      after: { status: motorcycle.status },
      ipAddress: ip,
      userAgent: ua,
    });
    return serializeMotorcycle(motorcycle);
  }

  async archive(id: string, actorId: string, ip?: string | null, ua?: string | null) {
    const existing = await this.prisma.motorcycle.findUnique({ where: { id }, select: MOTORCYCLE_SELECT });
    if (!existing) throw new NotFoundException('Moto no encontrada.');
    if (existing.status === 'INACTIVE') throw new BadRequestException('La moto ya se encuentra archivada.');
    if (existing.status === 'SOLD') throw new BadRequestException('No se puede archivar una moto vendida; su historial comercial debe conservarse.');
    const now = new Date();
    const motorcycle = await this.prisma.motorcycle.update({
      where: { id },
      data: { status: 'INACTIVE', archivedAt: now },
      select: { ...MOTORCYCLE_SELECT, supplier: { select: { id: true, name: true } } },
    });
    await this.audit.log({
      actorUserId: actorId,
      actorType: 'ADMIN_USER',
      action: 'MOTORCYCLE_ARCHIVED',
      entityType: 'Motorcycle',
      entityId: id,
      summary: `Moto archivada sin perder historial: ${motorcycle.brand} ${motorcycle.model} (${motorcycle.internalCode}).`,
      before: { status: existing.status },
      after: { status: 'INACTIVE', archivedAt: now.toISOString() },
      ipAddress: ip,
      userAgent: ua,
    });
    return { ok: true, status: 'INACTIVE' };
  }

  async restore(id: string, actorId: string, ip?: string | null, ua?: string | null) {
    const existing = await this.prisma.motorcycle.findUnique({ where: { id }, select: MOTORCYCLE_SELECT });
    if (!existing) throw new NotFoundException('Moto no encontrada.');
    if (existing.status !== 'INACTIVE') throw new BadRequestException('La moto no se encuentra archivada.');
    const motorcycle = await this.prisma.motorcycle.update({
      where: { id },
      data: { status: 'AVAILABLE', archivedAt: null },
      select: { ...MOTORCYCLE_SELECT, supplier: { select: { id: true, name: true } } },
    });
    await this.audit.log({
      actorUserId: actorId,
      actorType: 'ADMIN_USER',
      action: 'MOTORCYCLE_REACTIVATED',
      entityType: 'Motorcycle',
      entityId: id,
      summary: `Moto reactivada: ${motorcycle.brand} ${motorcycle.model} (${motorcycle.internalCode}).`,
      before: { status: existing.status },
      after: { status: 'AVAILABLE' },
      ipAddress: ip,
      userAgent: ua,
    });
    return serializeMotorcycle(motorcycle);
  }
}
