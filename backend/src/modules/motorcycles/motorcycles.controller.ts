import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Patch,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { MotorcyclesService } from './motorcycles.service';
import { CreateMotorcycleDto } from './dto/create-motorcycle.dto';
import { UpdateMotorcycleDto } from './dto/update-motorcycle.dto';
import { ListMotorcyclesQueryDto } from './dto/list-motorcycles.dto';
import { AdminSessionGuard } from '../../common/guards/admin-session.guard';
import { CsrfGuard } from '../../common/guards/csrf.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { CurrentAdmin, AdminAuthUser } from '../../common/decorators/current-admin.decorator';

@Controller('motorcycles')
@UseGuards(AdminSessionGuard, CsrfGuard, PermissionsGuard)
export class MotorcyclesController {
  constructor(private readonly motorcyclesService: MotorcyclesService) {}

  @Get()
  @RequirePermissions('motorcycles.read')
  list(@Query() query: ListMotorcyclesQueryDto) {
    return this.motorcyclesService.list(query);
  }

  @Post()
  @RequirePermissions('motorcycles.write')
  create(@Body() dto: CreateMotorcycleDto, @CurrentAdmin() admin: AdminAuthUser, @Req() req: Request) {
    return this.motorcyclesService.create(dto, admin.id, req.ip, req.header('user-agent'));
  }

  @Get(':id/photo')
  @RequirePermissions('motorcycles.read')
  async getPhoto(@Param('id', ParseUUIDPipe) id: string, @Res() res: Response) {
    const { buffer, mime } = await this.motorcyclesService.getPhoto(id);
    res.status(200).set({ 'Content-Type': mime, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' }).end(buffer);
  }

  @Get(':id')
  @RequirePermissions('motorcycles.read')
  getById(@Param('id', ParseUUIDPipe) id: string) {
    return this.motorcyclesService.getById(id);
  }

  @Patch(':id')
  @RequirePermissions('motorcycles.write')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateMotorcycleDto,
    @CurrentAdmin() admin: AdminAuthUser,
    @Req() req: Request,
  ) {
    return this.motorcyclesService.update(id, dto, admin.id, req.ip, req.header('user-agent'));
  }

  @Post(':id/reserve')
  @HttpCode(200)
  @RequirePermissions('motorcycles.write')
  reserve(@Param('id', ParseUUIDPipe) id: string, @CurrentAdmin() admin: AdminAuthUser, @Req() req: Request) {
    return this.motorcyclesService.reserve(id, admin.id, req.ip, req.header('user-agent'));
  }

  @Post(':id/release-reservation')
  @HttpCode(200)
  @RequirePermissions('motorcycles.write')
  releaseReservation(@Param('id', ParseUUIDPipe) id: string, @CurrentAdmin() admin: AdminAuthUser, @Req() req: Request) {
    return this.motorcyclesService.releaseReservation(id, admin.id, req.ip, req.header('user-agent'));
  }

  @Post(':id/archive')
  @HttpCode(200)
  @RequirePermissions('motorcycles.write')
  archive(@Param('id', ParseUUIDPipe) id: string, @CurrentAdmin() admin: AdminAuthUser, @Req() req: Request) {
    return this.motorcyclesService.archive(id, admin.id, req.ip, req.header('user-agent'));
  }

  @Post(':id/restore')
  @HttpCode(200)
  @RequirePermissions('motorcycles.write')
  restore(@Param('id', ParseUUIDPipe) id: string, @CurrentAdmin() admin: AdminAuthUser, @Req() req: Request) {
    return this.motorcyclesService.restore(id, admin.id, req.ip, req.header('user-agent'));
  }
}
