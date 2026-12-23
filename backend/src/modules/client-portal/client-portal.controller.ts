import { Body, Controller, Get, HttpCode, Post, Req, Res, UseGuards, ForbiddenException } from '@nestjs/common';
import { Request, Response } from 'express';
import { ClientPortalService } from './client-portal.service';
import { ClientLoginDto } from './dto/client-login.dto';
import { ClientSessionGuard } from '../../common/guards/client-session.guard';
import { ClientCsrfGuard } from '../../common/guards/client-csrf.guard';
import { CurrentClient, ClientAuthUser } from '../../common/decorators/current-client.decorator';
import { SimpleRateLimiter } from '../../common/security/rate-limiter';

// 10 intentos / 15 min por IP. RATE_LIMIT_NAMESPACE aísla corridas de prueba
// sin desactivar ni debilitar la protección en el sistema real.
const loginLimiter = new SimpleRateLimiter(
  10,
  15 * 60 * 1000,
  process.env.RATE_LIMIT_NAMESPACE || '',
);

@Controller('client-auth')
export class ClientPortalController {
  constructor(private readonly service: ClientPortalService) {}

  @Post('login')
  async login(@Body() dto: ClientLoginDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const ip = req.ip || 'unknown';
    const check = loginLimiter.check(`client-login:${ip}`);
    if (!check.allowed) {
      throw new ForbiddenException(`Demasiados intentos. Intentá nuevamente en ${check.retryAfterSeconds} segundos.`);
    }
    return this.service.login(dto.code, req, res);
  }

  @Post('logout')
  @HttpCode(200)
  @UseGuards(ClientSessionGuard, ClientCsrfGuard)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return this.service.logout(req, res);
  }

  @Get('me')
  @UseGuards(ClientSessionGuard)
  async me(@CurrentClient() client: ClientAuthUser) {
    return this.service.me(client);
  }

  @Get('summary')
  @UseGuards(ClientSessionGuard)
  async summary(@CurrentClient() client: ClientAuthUser) {
    return this.service.summary(client.clientId);
  }
}
