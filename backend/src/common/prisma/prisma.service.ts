import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(PrismaService.name);

  async onModuleInit() {
    // Etapa 1: la conexión se intenta solo si hay DATABASE_URL configurada.
    // No bloquea el arranque para permitir desarrollar la UI sin base activa.
    // En etapas posteriores, la conexión a BD será obligatoria para los módulos financieros.
    if (!process.env.DATABASE_URL) {
      this.logger.warn('DATABASE_URL no configurada. El backend inicia sin conexión a base de datos.');
      return;
    }

    try {
      await this.$connect();
      this.logger.log('Conexión a PostgreSQL establecida.');
    } catch (error) {
      this.logger.warn(
        `No se pudo conectar a PostgreSQL en el arranque. Se reintentará en la primera consulta. Detalle: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}
