import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query, Req, Res, UseGuards } from '@nestjs/common';
import { Request, Response } from 'express';
import { AdminSessionGuard } from '../../common/guards/admin-session.guard';
import { CsrfGuard } from '../../common/guards/csrf.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { CurrentAdmin, AdminAuthUser } from '../../common/decorators/current-admin.decorator';
import { SalesService } from './sales.service';
import { CreateSaleDto } from './dto/create-sale.dto';
import { ListSalesQueryDto } from './dto/list-sales.dto';
import { CancelSaleDto } from './dto/cancel-sale.dto';
import { RegisterPaymentDto, VoidPaymentDto, ConfirmCollectionDto } from './dto/payments.dto';

@Controller('sales')
@UseGuards(AdminSessionGuard, CsrfGuard, PermissionsGuard)
export class SalesController {
  constructor(private readonly salesService: SalesService) {}

  @Get('options')
  @RequirePermissions('sales.read')
  options() {
    return this.salesService.options();
  }

  @Get()
  @RequirePermissions('sales.read')
  list(@Query() query: ListSalesQueryDto) {
    return this.salesService.list(query);
  }

  @Post()
  @RequirePermissions('sales.write', 'finance.movements.write')
  create(@Body() dto: CreateSaleDto, @CurrentAdmin() admin: AdminAuthUser, @Req() req: Request) {
    return this.salesService.create(dto, admin.id, req.ip, req.header('user-agent'));
  }

  @Get('payments/:paymentId/proof')
  @RequirePermissions('sales.read')
  async getProof(@Param('paymentId', ParseUUIDPipe) paymentId: string, @Res() res: Response) {
    const { buffer, mime } = await this.salesService.getProof(paymentId);
    res.status(200).set({ 'Content-Type': mime, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' }).end(buffer);
  }

  @Get('checks/:checkId/photo')
  @RequirePermissions('sales.read')
  async getCheckPhoto(@Param('checkId', ParseUUIDPipe) checkId: string, @Res() res: Response) {
    const { buffer, mime } = await this.salesService.getCheckPhoto(checkId);
    res.status(200).set({ 'Content-Type': mime, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' }).end(buffer);
  }

  @Post('payments/:paymentId/void')
  @HttpCode(200)
  @RequirePermissions('sales.write', 'finance.movements.write')
  voidPayment(@Param('paymentId', ParseUUIDPipe) paymentId: string, @Body() dto: VoidPaymentDto, @CurrentAdmin() admin: AdminAuthUser, @Req() req: Request) {
    return this.salesService.voidPayment(paymentId, dto, admin.id, req.ip, req.header('user-agent'));
  }

  @Post('payments/:paymentId/confirm-collection')
  @HttpCode(200)
  @RequirePermissions('sales.write', 'finance.checks.write', 'finance.movements.write')
  confirmCollection(@Param('paymentId', ParseUUIDPipe) paymentId: string, @Body() dto: ConfirmCollectionDto, @CurrentAdmin() admin: AdminAuthUser, @Req() req: Request) {
    return this.salesService.confirmCollection(paymentId, dto, admin.id, req.ip, req.header('user-agent'));
  }

  @Get(':id')
  @RequirePermissions('sales.read')
  getById(@Param('id', ParseUUIDPipe) id: string) {
    return this.salesService.getById(id);
  }

  @Post(':id/cancel')
  @HttpCode(200)
  @RequirePermissions('sales.write')
  cancel(@Param('id', ParseUUIDPipe) id: string, @Body() dto: CancelSaleDto, @CurrentAdmin() admin: AdminAuthUser, @Req() req: Request) {
    return this.salesService.cancel(id, dto, admin.id, req.ip, req.header('user-agent'));
  }

  @Post(':id/payments')
  @RequirePermissions('sales.write', 'finance.movements.write')
  registerPayment(@Param('id', ParseUUIDPipe) id: string, @Body() dto: RegisterPaymentDto, @CurrentAdmin() admin: AdminAuthUser, @Req() req: Request) {
    return this.salesService.registerPayment(id, dto, admin.id, req.ip, req.header('user-agent'));
  }
}
