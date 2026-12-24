import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import cookieParser from 'cookie-parser';
import { json, RequestHandler } from 'express';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  app.setGlobalPrefix('api');
  app.use(cookieParser());
  const motorcycleJson = json({ limit: '3mb' });
  const parseMotorcycleBody: RequestHandler = (req, res, next) => motorcycleJson(req, res, next);
  app.use('/api/motorcycles', parseMotorcycleBody);
  const financialJson = json({ limit: '5mb' });
  const parseFinancialBody: RequestHandler = (req, res, next) => financialJson(req, res, next);
  app.use('/api/finance', parseFinancialBody);
  app.enableCors({
    origin: process.env.CORS_ORIGIN?.split(',').map((s) => s.trim()) ?? 'http://localhost:3000',
    credentials: true,
  });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  const port = Number(process.env.PORT) || 3001;
  await app.listen(port);
  // eslint-disable-next-line no-console
  console.log(`SF MOTOS API running on http://localhost:${port}/api`);
}

bootstrap();
