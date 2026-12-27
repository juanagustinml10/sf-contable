import { Body, Controller, Get, HttpCode, Param, Post, Query, Req, Res, UseGuards, ForbiddenException } from '@nestjs/common';
import { Request, Response } from 'express';
import { ClientPortalService } from './client-portal.service';
import { ClientLoginDto } from './dto/client-login.dto';
import { ClientSessionGuard } from '../../common/guards/client-session.guard';
import { ClientCsrfGuard } from '../../common/guards/client-csrf.guard';
import { CurrentClient, ClientAuthUser } from '../../common/decorators/current-client.decorator';
import { SimpleRateLimiter } from '../../common/security/rate-limiter';
import { PortalAccountService } from './portal-account.service';

// 10 intentos / 15 min por IP. RATE_LIMIT_NAMESPACE aísla corridas de prueba
// sin desactivar ni debilitar la protección en el sistema real.
const loginLimiter = new SimpleRateLimiter(
  10,
  15 * 60 * 1000,
  process.env.RATE_LIMIT_NAMESPACE || '',
);

@Controller('client-auth')
export class ClientPortalController {
  constructor(private readonly service: ClientPortalService, private readonly account: PortalAccountService) {}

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

  @Get('operations/:reference/photo')
  @UseGuards(ClientSessionGuard)
  async photo(@CurrentClient() client: ClientAuthUser, @Param('reference') reference: string, @Res() res: Response) {
    const file = await this.account.photo(client.clientId, reference);
    res.setHeader('Content-Type', file.mime);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(file.buffer);
  }

  @Get('payments/:reference/receipt')
  @UseGuards(ClientSessionGuard)
  async receipt(@CurrentClient() client: ClientAuthUser, @Param('reference') reference: string, @Query('download') download: string, @Res() res: Response) {
    const file = await this.account.receipt(client.clientId, reference);
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
    res.setHeader('Content-Disposition', `${download === '1' ? 'attachment' : 'inline'}; filename="${file.filename}"`);
    res.send(file.html);
  }
}
