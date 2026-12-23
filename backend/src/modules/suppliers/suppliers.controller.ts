import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { Request } from 'express';
import { SuppliersService } from './suppliers.service';
import { CreateSupplierDto } from './dto/create-supplier.dto';
import { UpdateSupplierDto } from './dto/update-supplier.dto';
import { ListSuppliersQueryDto } from './dto/list-suppliers.dto';
import { AdminSessionGuard } from '../../common/guards/admin-session.guard';
import { CsrfGuard } from '../../common/guards/csrf.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { CurrentAdmin, AdminAuthUser } from '../../common/decorators/current-admin.decorator';

@Controller('suppliers')
@UseGuards(AdminSessionGuard, CsrfGuard, PermissionsGuard)
export class SuppliersController {
  constructor(private readonly suppliersService: SuppliersService) {}

  @Get()
  @RequirePermissions('suppliers.read')
  list(@Query() query: ListSuppliersQueryDto) {
    return this.suppliersService.list(query);
  }

  @Post()
  @RequirePermissions('suppliers.write')
  create(@Body() dto: CreateSupplierDto, @CurrentAdmin() admin: AdminAuthUser, @Req() req: Request) {
    return this.suppliersService.create(dto, admin.id, req.ip, req.header('user-agent'));
  }

  @Get(':id')
  @RequirePermissions('suppliers.read')
  getById(@Param('id') id: string) {
    return this.suppliersService.getById(id);
  }

  @Patch(':id')
  @RequirePermissions('suppliers.write')
  update(
    @Param('id') id: string,
    @Body() dto: UpdateSupplierDto,
    @CurrentAdmin() admin: AdminAuthUser,
    @Req() req: Request,
  ) {
    return this.suppliersService.update(id, dto, admin.id, req.ip, req.header('user-agent'));
  }

  @Post(':id/archive')
  @HttpCode(200)
  @RequirePermissions('suppliers.write')
  archive(@Param('id') id: string, @CurrentAdmin() admin: AdminAuthUser, @Req() req: Request) {
    return this.suppliersService.archive(id, admin.id, req.ip, req.header('user-agent'));
  }

  @Post(':id/restore')
  @HttpCode(200)
  @RequirePermissions('suppliers.write')
  restore(@Param('id') id: string, @CurrentAdmin() admin: AdminAuthUser, @Req() req: Request) {
    return this.suppliersService.restore(id, admin.id, req.ip, req.header('user-agent'));
  }
}
