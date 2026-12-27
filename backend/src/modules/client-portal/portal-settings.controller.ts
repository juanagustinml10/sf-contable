import { Body, Controller, Get, Put, Req, UseGuards } from '@nestjs/common';
import { IsString, Matches } from 'class-validator';
import { Request } from 'express';
import { AdminSessionGuard } from '../../common/guards/admin-session.guard';
import { CsrfGuard } from '../../common/guards/csrf.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { CurrentAdmin, AdminAuthUser } from '../../common/decorators/current-admin.decorator';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';

class PortalSettingsDto {
  @IsString() @Matches(/^(\d{10,15})?$/, { message: 'Ingresá de 10 a 15 dígitos con código de país, sin espacios ni +, o dejá vacío para deshabilitar.' })
  whatsappNumber!: string;
}

@Controller('portal-settings')
@UseGuards(AdminSessionGuard, CsrfGuard, PermissionsGuard)
export class PortalSettingsController {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService) {}

  @Get()
  @RequirePermissions('config.read')
  async get() {
    const row = await this.prisma.systemSetting.findUnique({ where: { key: 'agency.portal.contact' } });
    return { whatsappNumber: (row?.value as any)?.whatsappNumber ?? process.env.AGENCY_WHATSAPP_NUMBER ?? '' };
  }

  @Put()
  @RequirePermissions('config.write')
  async save(@Body() dto: PortalSettingsDto, @CurrentAdmin() actor: AdminAuthUser, @Req() req: Request) {
    return this.prisma.$transaction(async tx => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(864209)`;
      const before = await tx.systemSetting.findUnique({ where: { key: 'agency.portal.contact' } });
      const value = { whatsappNumber: dto.whatsappNumber };
      const after = await tx.systemSetting.upsert({ where: { key: 'agency.portal.contact' }, update: { value }, create: { key: 'agency.portal.contact', value, description: 'Contacto manual de la agencia desde el portal. Sin mensajes automáticos.' } });
      await this.audit.log({ actorUserId: actor.id, actorType: 'ADMIN_USER', action: 'PORTAL_SETTINGS_UPDATED', entityType: 'SystemSetting', entityId: after.id, summary: 'Contacto de WhatsApp del portal actualizado.', before: before?.value, after: value, ipAddress: req.ip, userAgent: req.header('user-agent') }, tx);
      return value;
    });
  }
}
