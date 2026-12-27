import { Module } from '@nestjs/common';
import { ClientPortalController } from './client-portal.controller';
import { ClientPortalService } from './client-portal.service';
import { PortalAccountService } from './portal-account.service';
import { PortalSettingsController } from './portal-settings.controller';

@Module({
  controllers: [ClientPortalController, PortalSettingsController],
  providers: [ClientPortalService, PortalAccountService],
  exports: [ClientPortalService],
})
export class ClientPortalModule {}
