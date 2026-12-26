import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query, Req, Res, UseGuards } from '@nestjs/common';
import { Request, Response } from 'express';
import { AdminSessionGuard } from '../../common/guards/admin-session.guard';
import { CsrfGuard } from '../../common/guards/csrf.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { CurrentAdmin, AdminAuthUser } from '../../common/decorators/current-admin.decorator';
import { ExchangeService } from './exchange.service';
import { CreateExchangeDto, ListExchangesQueryDto, PreviewExchangeDto, VoidExchangeDto } from './dto/exchange.dto';

@Controller('finance/exchanges')
@UseGuards(AdminSessionGuard, CsrfGuard, PermissionsGuard)
export class ExchangeController {
  constructor(private readonly exchanges: ExchangeService) {}

  @Get()
  @RequirePermissions('finance.exchanges.read')
  list(@Query() query: ListExchangesQueryDto) { return this.exchanges.list(query); }

  @Post('preview')
  @HttpCode(200)
  @RequirePermissions('finance.exchanges.read')
  preview(@Body() dto: PreviewExchangeDto) { return this.exchanges.preview(dto); }

  @Post()
  @RequirePermissions('finance.exchanges.write')
  create(@Body() dto: CreateExchangeDto, @CurrentAdmin() admin: AdminAuthUser, @Req() req: Request) {
    return this.exchanges.create(dto, admin.id, req.ip, req.header('user-agent'));
  }

  @Get(':id')
  @RequirePermissions('finance.exchanges.read')
  detail(@Param('id', ParseUUIDPipe) id: string) { return this.exchanges.detail(id); }

  @Post(':id/void')
  @RequirePermissions('finance.exchanges.write')
  void(@Param('id', ParseUUIDPipe) id: string, @Body() dto: VoidExchangeDto, @CurrentAdmin() admin: AdminAuthUser, @Req() req: Request) {
    return this.exchanges.void(id, dto, admin.id, req.ip, req.header('user-agent'));
  }

  @Get(':id/proof')
  @RequirePermissions('finance.exchanges.read')
  async proof(@Param('id', ParseUUIDPipe) id: string, @Res() res: Response) {
    const file = await this.exchanges.proof(id);
    res.setHeader('Content-Type', file.contentType);
    res.setHeader('Content-Disposition', 'inline');
    res.send(file.bytes);
  }
}
