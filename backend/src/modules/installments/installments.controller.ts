import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { AdminSessionGuard } from '../../common/guards/admin-session.guard';
import { CsrfGuard } from '../../common/guards/csrf.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { InstallmentsService } from './installments.service';
import { ListInstallmentsQueryDto } from './dto/list-installments.dto';

@Controller('installments')
@UseGuards(AdminSessionGuard, CsrfGuard, PermissionsGuard)
export class InstallmentsController {
  constructor(private readonly installmentsService: InstallmentsService) {}

  @Get()
  @RequirePermissions('sales.read')
  list(@Query() query: ListInstallmentsQueryDto) {
    return this.installmentsService.list(query);
  }
}
