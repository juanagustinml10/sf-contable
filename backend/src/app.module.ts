import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { PrismaModule } from './common/prisma/prisma.module';
import { AuditModule } from './modules/audit/audit.module';
import { HealthModule } from './modules/health/health.module';
import { AuthModule } from './modules/auth/auth.module';
import { UsersModule } from './modules/users/users.module';
import { ClientPortalModule } from './modules/client-portal/client-portal.module';
import { ClientsModule } from './modules/clients/clients.module';
import { SuppliersModule } from './modules/suppliers/suppliers.module';
import { MotorcyclesModule } from './modules/motorcycles/motorcycles.module';
import { SalesModule } from './modules/sales/sales.module';
import { InstallmentsModule } from './modules/installments/installments.module';
import { FinanceModule } from './modules/finance/finance.module';
import { ExchangeModule } from './modules/currency-exchange/exchange.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
    }),
    PrismaModule,
    AuditModule,
    HealthModule,
    AuthModule,
    UsersModule,
    ClientPortalModule,
    ClientsModule,
    SuppliersModule,
    MotorcyclesModule,
    SalesModule,
    InstallmentsModule,
    FinanceModule,
    ExchangeModule,
    // Módulos futuros: Transactions, AccountsPayable, CashBanks, Checks,
    // Reports, Notifications, AiAssistant.
  ],
})
export class AppModule {}
