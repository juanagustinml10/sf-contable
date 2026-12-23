import { Injectable } from '@nestjs/common';
import { AuditAction, Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';

export interface AuditLogInput {
  actorUserId?: string | null;
  actorType: 'ADMIN_USER' | 'CLIENT' | 'SYSTEM';
  action: AuditAction;
  entityType: string;
  entityId?: string | null;
  summary?: string;
  before?: Prisma.JsonValue;
  after?: Prisma.JsonValue;
  metadata?: Prisma.JsonValue;
  ipAddress?: string | null;
  userAgent?: string | null;
}

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async log(input: AuditLogInput, db: Prisma.TransactionClient = this.prisma) {
    return db.auditLog.create({
      data: {
        actorUserId: input.actorUserId ?? null,
        actorType: input.actorType,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId ?? null,
        summary: input.summary,
        before: input.before as any,
        after: input.after as any,
        metadata: input.metadata as any,
        ipAddress: input.ipAddress ?? null,
        userAgent: input.userAgent ?? null,
      },
    });
  }
}
