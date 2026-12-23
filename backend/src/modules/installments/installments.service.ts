import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { ListInstallmentsQueryDto } from './dto/list-installments.dto';

function dec2(v: Prisma.Decimal) { return Number(v.toFixed(2)); }
function todayArgentinaDate() {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
  const y = parts.find((p) => p.type === 'year')?.value;
  const m = parts.find((p) => p.type === 'month')?.value;
  const d = parts.find((p) => p.type === 'day')?.value;
  return new Date(`${y}-${m}-${d}T00:00:00.000Z`);
}

@Injectable()
export class InstallmentsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(query: ListInstallmentsQueryDto) {
    const where: Prisma.SaleInstallmentWhereInput = { sale: { status: { not: 'CANCELLED' } } };
    if (query.saleId) where.saleId = query.saleId;
    if (query.clientId) where.sale = { ...(where.sale as any), clientId: query.clientId };
    if (query.status && query.status !== 'ALL') {
      if (query.status === 'OVERDUE') {
        where.status = { in: ['PENDING', 'PARTIALLY_PAID', 'OVERDUE'] };
        where.dueDate = { lt: todayArgentinaDate() };
      } else {
        where.status = query.status as any;
      }
    }

    const q = query.q?.trim();
    if (q) {
      where.AND = [
        {
          OR: [
            { sale: { saleNumber: { contains: q, mode: 'insensitive' } } },
            { sale: { client: { firstName: { contains: q, mode: 'insensitive' } } } },
            { sale: { client: { lastName: { contains: q, mode: 'insensitive' } } } },
            { sale: { client: { documentNumber: { contains: q, mode: 'insensitive' } } } },
            { sale: { motorcycle: { brand: { contains: q, mode: 'insensitive' } } } },
            { sale: { motorcycle: { model: { contains: q, mode: 'insensitive' } } } },
            { sale: { motorcycle: { internalCode: { contains: q, mode: 'insensitive' } } } },
          ],
        },
      ];
    }

    const page = query.page || 1;
    const limit = query.limit || 10;
    const sortBy = query.sortBy || 'dueDate';
    const sortDir = query.sortDir || 'asc';
    const orderBy: Prisma.SaleInstallmentOrderByWithRelationInput[] =
      sortBy === 'client'
        ? [{ sale: { client: { lastName: sortDir } } }, { sale: { client: { firstName: sortDir } } }, { dueDate: 'asc' }]
        : sortBy === 'status'
          ? [{ status: sortDir }, { dueDate: 'asc' }]
          : [{ dueDate: sortDir }, { number: 'asc' }];

    const [total, items] = await this.prisma.$transaction([
      this.prisma.saleInstallment.count({ where }),
      this.prisma.saleInstallment.findMany({
        where,
        include: {
          sale: {
            select: {
              id: true, saleNumber: true, currency: true, type: true,
              client: { select: { id: true, firstName: true, lastName: true, documentNumber: true, publicCode: true } },
              motorcycle: { select: { id: true, internalCode: true, brand: true, model: true, year: true } },
            },
          },
        },
        orderBy,
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

    const today = todayArgentinaDate();
    return {
      items: items.map((inst) => {
        const balance = Prisma.Decimal.max(new Prisma.Decimal(inst.totalAmount).minus(inst.paidAmount), new Prisma.Decimal(0));
        const isOverdue = inst.status !== 'PAID' && inst.status !== 'CANCELED' && new Date(inst.dueDate) < today;
        const effectiveStatus = isOverdue && (inst.status === 'PENDING' || inst.status === 'OVERDUE') ? 'OVERDUE' : inst.status;
        return {
          id: inst.id,
          saleId: inst.saleId,
          number: inst.number,
          dueDate: inst.dueDate,
          amount: dec2(inst.amount),
          paidAmount: dec2(inst.paidAmount),
          surchargeAmount: dec2(inst.surchargeAmount),
          totalAmount: dec2(inst.totalAmount),
          balance: dec2(balance),
          currency: inst.currency,
          status: effectiveStatus,
          isOverdue,
          sale: inst.sale,
        };
      }),
      total, page, limit, totalPages: Math.max(1, Math.ceil(total / limit)),
    };
  }
}
