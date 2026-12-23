import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuditAction, Currency, MotorcycleStatus, Prisma } from '@prisma/client';
import { randomBytes, randomUUID } from 'crypto';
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

function photoDirectory() {
  return path.resolve(process.env.MOTORCYCLE_PHOTO_DIR || path.join('storage', 'motorcycles'));
}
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

function auditSnapshot(row: Prisma.MotorcycleGetPayload<{ select: typeof MOTORCYCLE_SELECT }>) {
  const { brand, model, year, color, displacement, chassisNumber, engineNumber, supplierId, entryDate, notes } = row;
  return {
    brand, model, year, color, displacement, chassisNumber, engineNumber, supplierId, notes,
    entryDate: entryDate.toISOString().slice(0, 10),
    purchasePrice: row.purchasePrice?.toFixed(2) ?? null,
    salePrice: row.salePrice.toFixed(2),
    currency: row.currency,
  };
}

@Injectable()
export class MotorcyclesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private async savePhoto(motorcycleId: string, photoData: string): Promise<string> {
    const match = /^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=\r\n]+)$/.exec(photoData);
    if (!match) throw new BadRequestException('Formato de fotografía no válido.');
    const ext = match[1] === 'jpeg' ? 'jpg' : match[1];
    const buffer = Buffer.from(match[2].replace(/\r?\n/g, ''), 'base64');
    if (buffer.length === 0 || buffer.length > MAX_PHOTO_BYTES) {
      throw new BadRequestException('La fotografía es demasiado grande o estǭ vacía.');
    }
    const png = buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    const jpeg = buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    const webp = buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP';
    const valid = (ext === 'png' && png) || (ext === 'jpg' && jpeg) || (ext === 'webp' && webp);
    if (!valid) throw new BadRequestException('El contenido del archivo no corresponde a una imagen válida.');

    await mkdir(photoDirectory(), { recursive: true });
    const fileName = `${motorcycleId}-${randomBytes(6).toString('hex')}.${ext}`;
    await writeFile(path.join(photoDirectory(), fileName), buffer, { mode: 0o600 });
    return fileName;
  }

  private async removePhoto(photoPath: string | null) {
    if (!photoPath) return;
    const safe = path.basename(photoPath);
    // Solo se eliminan archivos generados por la aplicación dentro de photoDirectory().
    if (!/^(?:MOT-\d+|[0-9a-f-]{36})-[0-9a-f]{12}\.(jpg|png|webp)$/i.test(safe)) return;
    await unlink(path.join(photoDirectory(), safe)).catch(() => undefined);
  }

  async getPhoto(id: string): Promise<{ buffer: Buffer; mime: string }> {
    const motorcycle = await this.prisma.motorcycle.findUnique({
      where: { id },
      select: { photoPath: true },
    });
    if (!motorcycle || !motorcycle.photoPath) throw new NotFoundException('Fotografía no disponible.');
    const fullPath = path.join(photoDirectory(), path.basename(motorcycle.photoPath));
    if (!fullPath.startsWith(photoDirectory() + path.sep)) throw new NotFoundException('Fotografía no disponible.');
    try {
      const buffer = await readFile(fullPath);
      const ext = path.extname(fullPath).toLowerCase();
      const mime = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
      return { buffer, mime };
    } catch {
      throw new NotFoundException('Fotografía no disponible.');
    }
  }

  private async ensureSupplierExists(supplierId?: string | null) {
    if (!supplierId) return;
    const supplier = await this.prisma.supplier.findUnique({ where: { id: supplierId }, select: { id: true } });
    if (!supplier) throw new BadRequestException('El proveedor seleccionado no existe.');
  }

  private handleUniqueError(e: unknown): never {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
      const target = String(e.meta?.target ?? '');
      if (target.includes('chassisNumber')) throw new ConflictException('Ya existe una moto con ese número de chasis.');
      if (target.includes('engineNumber')) throw new ConflictException('Ya existe una moto con ese número de motor.');
      if (target.includes('plate')) throw new ConflictException('Ya existe una moto con esa patente.');
      throw new ConflictException('Ya existe una moto con ese identificador único.');
    }
    throw e;
  }

  async create(dto: CreateMotorcycleDto, actorId: string, ip?: string | null, ua?: string | null) {
    await this.ensureSupplierExists(dto.supplierId);
    const id = randomUUID();
    const photoPath = dto.photoData ? await this.savePhoto(id, dto.photoData) : null;

    try {
      return await this.prisma.$transaction(async (tx) => {
        const [{ sequence }] = await tx.$queryRaw<Array<{ sequence: bigint }>>`SELECT nextval('"Motorcycle_internal_code_seq"') AS sequence`;
        const motorcycle = await tx.motorcycle.create({
          data: {
            id,
            internalCode: 'MOT-' + sequence.toString().padStart(5, '0'),
            brand: dto.brand.trim(),
            model: dto.model.trim(),
            year: dto.year ?? null,
            color: dto.color ?? null,
            displacement: dto.displacement ?? null,
            chassisNumber: dto.chassisNumber ?? null,
            engineNumber: dto.engineNumber ?? null,
            supplierId: dto.supplierId ?? null,
            entryDate: new Date(dto.entryDate),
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

        await this.audit.log({
          actorUserId: actorId,
          actorType: 'ADMIN_USER',
          action: 'MOTORCYCLE_CREATED',
          entityType: 'Motorcycle',
          entityId: motorcycle.id,
          summary: `Moto ingresada: ${motorcycle.brand} ${motorcycle.model} (${motorcycle.internalCode}). Sin movimientos financieros.`,
          after: { ...auditSnapshot(motorcycle), hasPhoto: Boolean(motorcycle.photoPath) },
          ipAddress: ip,
          userAgent: ua,
        }, tx);
        return serializeMotorcycle(motorcycle);
      });
    } catch (e) {
      await this.removePhoto(photoPath);
      this.handleUniqueError(e);
    }
  }

  async update(id: string, dto: UpdateMotorcycleDto, actorId: string, ip?: string | null, ua?: string | null) {
    await this.ensureSupplierExists(dto.supplierId);
    const newPhotoPath = dto.photoData ? await this.savePhoto(id, dto.photoData) : null;

    try {
      const { motorcycle, oldPhotoPath } = await this.prisma.$transaction(async (tx) => {
        const existing = await this.lockMotorcycle(tx, id);
        if (existing.status === 'SOLD' || existing.status === 'INACTIVE') {
          throw new BadRequestException('No se puede editar una moto vendida o archivada.');
        }
        if (dto.currency && dto.currency !== existing.currency && existing.purchasePrice !== null && dto.purchasePrice === undefined) {
          throw new BadRequestException('Indicá el costo en la nueva moneda o dejalo como desconocido.');
        }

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
        if (dto.photoData !== undefined) data.photoPath = newPhotoPath;

        const motorcycle = await tx.motorcycle.update({
          where: { id },
          data,
          select: { ...MOTORCYCLE_SELECT, supplier: { select: { id: true, name: true } } },
        });
        await this.audit.log({
          actorUserId: actorId,
          actorType: 'ADMIN_USER',
          action: 'MOTORCYCLE_UPDATED',
          entityType: 'Motorcycle',
          entityId: id,
          summary: `Datos y/o precios de referencia actualizados: ${motorcycle.brand} ${motorcycle.model} (${motorcycle.internalCode}).`,
          before: { ...auditSnapshot(existing), hasPhoto: Boolean(existing.photoPath), photoChanged: false },
          after: { ...auditSnapshot(motorcycle), hasPhoto: Boolean(motorcycle.photoPath), photoChanged: dto.photoData !== undefined },
          ipAddress: ip,
          userAgent: ua,
        }, tx);
        return { motorcycle, oldPhotoPath: existing.photoPath };
      });
      if (dto.photoData !== undefined) await this.removePhoto(oldPhotoPath);
      return serializeMotorcycle(motorcycle);
    } catch (e) {
      await this.removePhoto(newPhotoPath);
      this.handleUniqueError(e);
    }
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
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        select: {
          id: true,
          action: true,
          summary: true,
          before: true,
          after: true,
          createdAt: true,
          actorUser: { select: { name: true } },
        },
      }),
      this.prisma.purchase.findMany({
        where: { motorcycleId: id },
        orderBy: { purchaseDate: 'desc' },
      }),
      this.prisma.financialMovement.findMany({
        where: { motorcycleId: id },
        orderBy: { occurredAt: 'desc' },
      }),
    ]);

    // Ganancia bruta estimada solo si se conoce el costo y ambas cifras estǭn en la misma moneda.
    const estimatedGrossProfit =
      motorcycle.purchasePrice !== null && motorcycle.currency
        ? {
            amount: Number(motorcycle.salePrice.minus(motorcycle.purchasePrice).toFixed(2)),
            currency: motorcycle.currency,
            comparable: true,
            notes: 'Precio de referencia menos costo de adquisición conocido; sin gastos adicionales ni impuestos.',
          }
        : null;

    return {
      motorcycle: serializeMotorcycle(motorcycle),
      estimatedGrossProfit,
      additionalExpenses: [], // Se implementará junto con compras/gastos en etapas posteriores.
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
        before: h.before,
        after: h.after,
        createdAt: h.createdAt,
        actorName: h.actorUser?.name ?? 'Sistema',
      })),
    };
  }

  private async lockMotorcycle(tx: Prisma.TransactionClient, id: string) {
    await tx.$queryRaw`SELECT id FROM "Motorcycle" WHERE id = ${id}::uuid FOR UPDATE`;
    const motorcycle = await tx.motorcycle.findUnique({ where: { id }, select: MOTORCYCLE_SELECT });
    if (!motorcycle) throw new NotFoundException('Moto no encontrada.');
    return motorcycle;
  }

  private async transition(
    id: string, actorId: string, ip: string | null | undefined, ua: string | null | undefined,
    allowed: MotorcycleStatus[], status: MotorcycleStatus, action: AuditAction, label: string, error: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const existing = await this.lockMotorcycle(tx, id);
      if (!allowed.includes(existing.status)) throw new BadRequestException(error);
      const archivedAt = status === 'INACTIVE' ? new Date() : null;
      const motorcycle = await tx.motorcycle.update({
        where: { id },
        data: { status, archivedAt },
        select: { ...MOTORCYCLE_SELECT, supplier: { select: { id: true, name: true } } },
      });
      await this.audit.log({
        actorUserId: actorId,
        actorType: 'ADMIN_USER',
        action,
        entityType: 'Motorcycle',
        entityId: id,
        summary: `${label}: ${motorcycle.brand} ${motorcycle.model} (${motorcycle.internalCode}).`,
        before: { status: existing.status, archivedAt: existing.archivedAt?.toISOString() ?? null },
        after: { status, archivedAt: archivedAt?.toISOString() ?? null },
        ipAddress: ip,
        userAgent: ua,
      }, tx);
      return serializeMotorcycle(motorcycle);
    });
  }

  reserve(id: string, actorId: string, ip?: string | null, ua?: string | null) {
    return this.transition(id, actorId, ip, ua, ['AVAILABLE'], 'RESERVED',
      'MOTORCYCLE_RESERVED', 'Moto reservada', 'Solo se puede reservar una moto disponible.');
  }

  releaseReservation(id: string, actorId: string, ip?: string | null, ua?: string | null) {
    return this.transition(id, actorId, ip, ua, ['RESERVED'], 'AVAILABLE',
      'MOTORCYCLE_RESERVATION_RELEASED', 'Reserva liberada', 'La moto no se encuentra reservada.');
  }

  async archive(id: string, actorId: string, ip?: string | null, ua?: string | null) {
    await this.transition(id, actorId, ip, ua, ['AVAILABLE', 'RESERVED'], 'INACTIVE',
      'MOTORCYCLE_ARCHIVED', 'Moto archivada', 'Solo se pueden archivar motos disponibles o reservadas.');
    return { ok: true, status: 'INACTIVE' };
  }

  restore(id: string, actorId: string, ip?: string | null, ua?: string | null) {
    return this.transition(id, actorId, ip, ua, ['INACTIVE'], 'AVAILABLE',
      'MOTORCYCLE_REACTIVATED', 'Moto reactivada', 'La moto no se encuentra archivada.');
  }
}
