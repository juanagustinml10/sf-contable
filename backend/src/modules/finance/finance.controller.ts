import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query, Req, Res, UseGuards } from '@nestjs/common';
import { Request, Response } from 'express';
import { AdminSessionGuard } from '../../common/guards/admin-session.guard';
import { CsrfGuard } from '../../common/guards/csrf.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { CurrentAdmin, AdminAuthUser } from '../../common/decorators/current-admin.decorator';
import { FinanceService } from './finance.service';
import { CheckStatusDto, CreateAccountDto, CreateCashAuditDto, CreateCategoryDto, CreateCheckDto, CreateManualMovementDto, CreatePayableDto, CreateTransferDto, ListMovementsQueryDto, ListPayablesQueryDto, PayPayableDto, UpdateAccountDto, UpdateCategoryDto, UpdatePayableDto, VoidMovementDto } from './dto/finance.dto';
import { CloseCashAuditDto, FinancialOpeningDto, OpenCashAuditDto } from './dto/finance.dto';
import { ReconcileDto, MotorcycleCostDto } from './dto/integration.dto';

@Controller('finance')
@UseGuards(AdminSessionGuard, CsrfGuard, PermissionsGuard)
export class FinanceController {
  constructor(private readonly finance: FinanceService) {}

  @Get('reconciliation')
  @RequirePermissions('finance.movements.read')
  reconciliation() { return this.finance.reconciliation(); }

  @Post('reconciliation')
  @RequirePermissions('config.write', 'finance.movements.write')
  reconcile(@Body() dto: ReconcileDto, @CurrentAdmin() admin: AdminAuthUser) { return this.finance.reconcile(dto, admin.id); }

  @Post('motorcycle-costs')
  @RequirePermissions('motorcycles.write', 'finance.movements.write')
  cost(@Body() dto: MotorcycleCostDto, @CurrentAdmin() admin: AdminAuthUser) { return this.finance.motorcycleCost(dto, admin.id); }

  @Get('accounts')
  @RequirePermissions('finance.accounts.read')
  listAccounts() { return this.finance.listAccounts(); }

  @Post('accounts')
  @RequirePermissions('finance.accounts.write')
  createAccount(@Body() dto: CreateAccountDto, @CurrentAdmin() admin: AdminAuthUser, @Req() req: Request) {
    return this.finance.createAccount(dto, admin.id, req.ip, req.header('user-agent'));
  }

  @Patch('accounts/:id')
  @RequirePermissions('finance.accounts.write')
  updateAccount(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateAccountDto, @CurrentAdmin() admin: AdminAuthUser, @Req() req: Request) {
    return this.finance.updateAccount(id, dto, admin.id, req.ip, req.header('user-agent'));
  }

  @Get('categories')
  @RequirePermissions('finance.movements.read')
  listCategories() { return this.finance.listCategories(); }

  @Post('categories')
  @RequirePermissions('finance.movements.write')
  createCategory(@Body() dto: CreateCategoryDto, @CurrentAdmin() admin: AdminAuthUser) {
    return this.finance.createCategory(dto, admin.id);
  }

  @Patch('categories/:id')
  @RequirePermissions('finance.movements.write')
  updateCategory(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateCategoryDto, @CurrentAdmin() admin: AdminAuthUser) {
    return this.finance.updateCategory(id, dto, admin.id);
  }

  @Get('movements')
  @RequirePermissions('finance.movements.read')
  listMovements(@Query() query: ListMovementsQueryDto) { return this.finance.listMovements(query); }

  @Post('movements')
  @RequirePermissions('finance.movements.write')
  createMovement(@Body() dto: CreateManualMovementDto, @CurrentAdmin() admin: AdminAuthUser, @Req() req: Request) {
    return this.finance.createManualMovement(dto, admin.id, req.ip, req.header('user-agent'));
  }

  @Post('movements/:id/void')
  @RequirePermissions('finance.movements.write')
  voidMovement(@Param('id', ParseUUIDPipe) id: string, @Body() dto: VoidMovementDto, @CurrentAdmin() admin: AdminAuthUser, @Req() req: Request) {
    return this.finance.voidMovement(id, dto, admin.id, req.ip, req.header('user-agent'));
  }

  @Post('transfers')
  @RequirePermissions('finance.movements.write')
  createTransfer(@Body() dto: CreateTransferDto, @CurrentAdmin() admin: AdminAuthUser, @Req() req: Request) {
    return this.finance.createTransfer(dto, admin.id, req.ip, req.header('user-agent'));
  }

  @Get('payables')
  @RequirePermissions('finance.payables.read')
  listPayables(@Query() query: ListPayablesQueryDto) { return this.finance.listPayables(query); }

  @Post('payables')
  @RequirePermissions('finance.payables.write')
  createPayable(@Body() dto: CreatePayableDto, @CurrentAdmin() admin: AdminAuthUser, @Req() req: Request) {
    return this.finance.createPayable(dto, admin.id, req.ip, req.header('user-agent'));
  }

  @Patch('payables/:id')
  @RequirePermissions('finance.payables.write')
  updatePayable(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdatePayableDto, @CurrentAdmin() admin: AdminAuthUser, @Req() req: Request) {
    return this.finance.updatePayable(id, dto, admin.id, req.ip, req.header('user-agent'));
  }

  @Post('payables/:id/payments')
  @RequirePermissions('finance.payables.write')
  payPayable(@Param('id', ParseUUIDPipe) id: string, @Body() dto: PayPayableDto, @CurrentAdmin() admin: AdminAuthUser, @Req() req: Request) {
    return this.finance.payPayable(id, dto, admin.id, req.ip, req.header('user-agent'));
  }

  @Get('checks')
  @RequirePermissions('finance.checks.read')
  listChecks() { return this.finance.listChecks(); }

  @Post('checks')
  @RequirePermissions('finance.checks.write')
  createCheck(@Body() dto: CreateCheckDto, @CurrentAdmin() admin: AdminAuthUser, @Req() req: Request) {
    return this.finance.createCheck(dto, admin.id, req.ip, req.header('user-agent'));
  }

  @Post('checks/:id/status')
  @RequirePermissions('finance.checks.write')
  changeCheckStatus(@Param('id', ParseUUIDPipe) id: string, @Body() dto: CheckStatusDto, @CurrentAdmin() admin: AdminAuthUser, @Req() req: Request) {
    return this.finance.changeCheckStatus(id, dto, admin.id, req.ip, req.header('user-agent'));
  }

  @Get('cash-audits')
  @RequirePermissions('finance.cash_audits.read')
  listCashAudits(@Query() query: ListMovementsQueryDto) { return this.finance.listCashAudits(query.accountId); }

  @Post('cash-audits')
  @RequirePermissions('finance.cash_audits.write')
  createCashAudit(@Body() dto: CreateCashAuditDto, @CurrentAdmin() admin: AdminAuthUser, @Req() req: Request) {
    return this.finance.createCashAudit(dto, admin.id, req.ip, req.header('user-agent'));
  }

  @Get('cash-flow')
  @RequirePermissions('finance.movements.read')
  cashFlow(@Query() query: ListMovementsQueryDto) { return this.finance.cashFlow(query); }

  @Get('summary')
  @RequirePermissions('finance.accounts.read', 'finance.movements.read', 'finance.payables.read', 'finance.checks.read')
  summary(@Query() query: ListMovementsQueryDto) { return this.finance.summary(query); }

  @Get('opening')
  @RequirePermissions('finance.accounts.read')
  opening() { return this.finance.opening(); }

  @Post('opening')
  @RequirePermissions('config.write', 'finance.accounts.write')
  configureOpening(@Body() dto: FinancialOpeningDto, @CurrentAdmin() admin: AdminAuthUser) { return this.finance.configureOpening(dto, admin.id); }

  @Post('cash-audits/open')
  @RequirePermissions('finance.cash_audits.write')
  openCashAudit(@Body() dto: OpenCashAuditDto, @CurrentAdmin() admin: AdminAuthUser) { return this.finance.openCashAudit(dto, admin.id); }

  @Post('cash-audits/:id/close')
  @RequirePermissions('finance.cash_audits.write')
  closeCashAudit(@Param('id', ParseUUIDPipe) id: string, @Body() dto: CloseCashAuditDto, @CurrentAdmin() admin: AdminAuthUser) { return this.finance.closeCashAudit(id, dto, admin.id); }

  @Get('movements/:id/proof')
  @RequirePermissions('finance.movements.read')
  async movementProof(@Param('id', ParseUUIDPipe) id: string, @Res() res: Response) {
    const file = await this.finance.file(id, 'movement');
    res.set({ 'Content-Type': file.contentType, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Disposition': 'inline' }).send(file.bytes);
  }

  @Get('checks/:id/photo')
  @RequirePermissions('finance.checks.read')
  async checkPhoto(@Param('id', ParseUUIDPipe) id: string, @Res() res: Response) {
    const file = await this.finance.file(id, 'check');
    res.set({ 'Content-Type': file.contentType, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Disposition': 'inline' }).send(file.bytes);
  }
}
