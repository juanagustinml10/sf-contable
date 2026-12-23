import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { Request } from 'express';
import { ClientsService } from './clients.service';
import { CreateClientDto } from './dto/create-client.dto';
import { UpdateClientDto } from './dto/update-client.dto';
import { ListClientsQueryDto } from './dto/list-clients.dto';
import { ClientPortalService } from '../client-portal/client-portal.service';
import { AdminSessionGuard } from '../../common/guards/admin-session.guard';
import { CsrfGuard } from '../../common/guards/csrf.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { CurrentAdmin, AdminAuthUser } from '../../common/decorators/current-admin.decorator';

@Controller('clients')
@UseGuards(AdminSessionGuard, CsrfGuard, PermissionsGuard)
export class ClientsController {
  constructor(
    private readonly clientsService: ClientsService,
    private readonly clientPortalService: ClientPortalService,
  ) {}

  @Get()
  @RequirePermissions('clients.read')
  list(@Query() query: ListClientsQueryDto) {
    return this.clientsService.list(query);
  }

  @Post()
  @RequirePermissions('clients.write')
  create(@Body() dto: CreateClientDto, @CurrentAdmin() admin: AdminAuthUser, @Req() req: Request) {
    // Devuelve el código de acceso una sola vez.
    return this.clientsService.create(dto, admin.id, req.ip, req.header('user-agent'));
  }

  @Get(':id')
  @RequirePermissions('clients.read')
  getById(@Param('id') id: string) {
    return this.clientsService.getById(id);
  }

  @Patch(':id')
  @RequirePermissions('clients.write')
  update(
    @Param('id') id: string,
    @Body() dto: UpdateClientDto,
    @CurrentAdmin() admin: AdminAuthUser,
    @Req() req: Request,
  ) {
    return this.clientsService.update(id, dto, admin.id, req.ip, req.header('user-agent'));
  }

  @Post(':id/archive')
  @HttpCode(200)
  @RequirePermissions('clients.write')
  archive(@Param('id') id: string, @CurrentAdmin() admin: AdminAuthUser, @Req() req: Request) {
    return this.clientsService.archive(id, admin.id, req.ip, req.header('user-agent'));
  }

  @Post(':id/restore')
  @HttpCode(200)
  @RequirePermissions('clients.write')
  restore(@Param('id') id: string, @CurrentAdmin() admin: AdminAuthUser, @Req() req: Request) {
    return this.clientsService.restore(id, admin.id, req.ip, req.header('user-agent'));
  }

  @Post(':id/access-code/revoke')
  @HttpCode(200)
  @RequirePermissions('clients.manage_access')
  revokeAccess(@Param('id') id: string, @CurrentAdmin() admin: AdminAuthUser, @Req() req: Request) {
    return this.clientsService.revokeAccess(id, admin.id, req.ip, req.header('user-agent'));
  }

  @Post(':id/access-code')
  @RequirePermissions('clients.manage_access')
  generateAccessCode(@Param('id') id: string, @CurrentAdmin() admin: AdminAuthUser, @Req() req: Request) {
    // Devuelve el código UNA sola vez. No se registra en logs.
    return this.clientPortalService.generateAccessCode(id, admin.id, req.ip, req.header('user-agent'));
  }
}
