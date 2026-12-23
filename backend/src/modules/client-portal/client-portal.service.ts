import { Injectable, UnauthorizedException } from '@nestjs/common';
import { createHmac } from 'crypto';
import { Request, Response } from 'express';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { generateOpaqueToken, hashToken, generateCsrfToken, generateClientAccessCode } from '../../common/security/token.util';

function getCookieBaseOptions() {
  const isProd = process.env.NODE_ENV === 'production';
  return { httpOnly: true as const, secure: isProd, sameSite: 'lax' as const, path: '/' };
}

@Injectable()
export class ClientPortalService {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService) {}

  private hashAccessCode(code: string): string {
    const pepper = process.env.CLIENT_CODE_PEPPER || 'dev-pepper-change-me';
    return createHmac('sha256', pepper).update(code).digest('hex');
  }

  private getTtlMs() {
    const hours = Number(process.env.CLIENT_SESSION_TTL_HOURS || 2);
    return hours * 60 * 60 * 1000;
  }
  private getMaxAttempts() { return Number(process.env.CLIENT_LOGIN_MAX_ATTEMPTS || 5); }
  private getLockMs() { return Number(process.env.CLIENT_LOGIN_LOCK_MINUTES || 15) * 60 * 1000; }

  async login(code: string, req: Request, res: Response) {
    // Nunca registrar el código.
    const codeHash = this.hashAccessCode(code);
    const client = await this.prisma.client.findFirst({ where: { accessCodeHash: codeHash, accessCodeActive: true } });
    const ip = req.ip;
    const ua = req.header('user-agent') || null;

    if (!client) {
      await this.audit.log({
        actorType: 'CLIENT',
        action: 'CLIENT_PORTAL_LOGIN_FAILED',
        entityType: 'Client',
        summary: 'Intento fallido de acceso al portal (código inválido).',
        ipAddress: ip,
        userAgent: ua,
      });
      throw new UnauthorizedException('El código ingresado no es válido.');
    }

    if (client.status !== 'ACTIVE') {
      throw new UnauthorizedException('La cuenta no se encuentra activa. Contactá a la agencia.');
    }

    if (client.accessCodeLockedUntil && client.accessCodeLockedUntil > new Date()) {
      throw new UnauthorizedException('El acceso está bloqueado temporalmente por intentos fallidos. Intentá más tarde.');
    }

    // El código ya matcheó por hash; reseteamos intentos y creamos sesión.
    const sessionToken = generateOpaqueToken();
    const csrfToken = generateCsrfToken();
    const expiresAt = new Date(Date.now() + this.getTtlMs());

    await this.prisma.$transaction([
      this.prisma.client.update({
        where: { id: client.id },
        data: { accessCodeFailedAttempts: 0, accessCodeLockedUntil: null },
      }),
      this.prisma.clientSession.create({
        data: {
          clientId: client.id,
          tokenHash: hashToken(sessionToken),
          csrfTokenHash: hashToken(csrfToken),
          expiresAt,
          ipAddress: ip,
          userAgent: ua,
        },
      }),
    ]);

    await this.audit.log({
      actorType: 'CLIENT',
      action: 'CLIENT_PORTAL_LOGIN_SUCCESS',
      entityType: 'Client',
      entityId: client.id,
      summary: 'Ingreso exitoso al portal de cliente.',
      ipAddress: ip,
      userAgent: ua,
    });

    this.setCookies(res, sessionToken, csrfToken, expiresAt);
    return { ok: true, csrfToken, client: this.serializeClient(client) };
  }

  async registerFailedAttemptByCodeShape() {
    // No-op: no podemos identificar cliente cuando el código no existe.
  }

  async logout(req: Request, res: Response) {
    const cookieName = process.env.CLIENT_SESSION_COOKIE || 'sfm_client_session';
    const token = req.cookies?.[cookieName];
    if (token) {
      const session = await this.prisma.clientSession.findUnique({ where: { tokenHash: hashToken(token) } });
      if (session && !session.revokedAt) {
        await this.prisma.clientSession.update({ where: { id: session.id }, data: { revokedAt: new Date() } });
        await this.audit.log({
          actorType: 'CLIENT',
          action: 'CLIENT_PORTAL_LOGOUT',
          entityType: 'ClientSession',
          entityId: session.id,
          summary: 'Cierre de sesión del portal de cliente.',
          ipAddress: req.ip,
          userAgent: req.header('user-agent') || null,
        });
      }
    }
    this.clearCookies(res);
    return { ok: true };
  }

  async me(clientUser: any) {
    const client = await this.prisma.client.findUnique({ where: { id: clientUser.clientId } });
    if (!client) throw new UnauthorizedException('Sesión no válida.');
    return { client: this.serializeClient(client) };
  }

  /**
   * Datos del portal exclusivamente del cliente autenticado.
   * Los módulos financieros aún no están implementados: las secciones se devuelven
   * vacías en lugar de mostrar saldos demostrativos.
   */
  async summary(clientId: string) {
    const sales = await this.prisma.sale.findMany({
      where: { clientId, status: { not: 'CANCELLED' } },
      select: {
        id: true, saleNumber: true, saleDate: true, finalPrice: true, currency: true, status: true, type: true,
        motorcycle: { select: { brand: true, model: true, year: true } },
        payments: { where: { status: 'CONFIRMED' }, select: { amount: true } },
      },
      orderBy: { saleDate: 'desc' },
      take: 30,
    });
    const saleIds = sales.map((s) => s.id);
    const installments = saleIds.length
      ? await this.prisma.saleInstallment.findMany({
          where: { saleId: { in: saleIds }, status: { not: 'CANCELED' } },
          select: { id: true, saleId: true, number: true, dueDate: true, totalAmount: true, paidAmount: true, currency: true, status: true, sale: { select: { saleNumber: true } } },
          orderBy: { dueDate: 'asc' },
        })
      : [];
    const payments = saleIds.length
      ? await this.prisma.payment.findMany({
          where: { saleId: { in: saleIds }, status: { in: ['CONFIRMED', 'PENDING_COLLECTION'] } },
          select: { id: true, receiptNumber: true, paidAt: true, amount: true, currency: true, method: true, status: true, sale: { select: { saleNumber: true } } },
          orderBy: { paidAt: 'desc' },
          take: 30,
        })
      : [];

    const operations = sales.map((s) => {
      const collected = s.payments.reduce((acc, p) => acc + Number(p.amount), 0);
      const finalPrice = Number(s.finalPrice);
      return {
        id: s.id,
        saleNumber: s.saleNumber,
        saleDate: s.saleDate,
        finalPrice,
        currency: s.currency,
        status: s.status,
        type: s.type,
        motorcycle: s.motorcycle,
        totalPaid: Number(collected.toFixed(2)),
        balance: Number(Math.max(finalPrice - collected, 0).toFixed(2)),
      };
    });

    const todayStr = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    const todayDate = new Date(todayStr + 'T00:00:00.000Z');
    const mappedInstallments = installments.map((i) => {
      const balance = Math.max(Number(i.totalAmount) - Number(i.paidAmount), 0);
      const isOverdue = i.status !== 'PAID' && new Date(i.dueDate) < todayDate;
      return {
        id: i.id, saleId: i.saleId, saleNumber: i.sale.saleNumber, number: i.number, dueDate: i.dueDate,
        totalAmount: Number(i.totalAmount), paidAmount: Number(i.paidAmount), balance: Number(balance.toFixed(2)),
        currency: i.currency, status: isOverdue && (i.status === 'PENDING' || i.status === 'OVERDUE') ? 'OVERDUE' : i.status,
      };
    });

    return {
      financialModulesAvailable: true,
      sections: {
        operations,
        installments: mappedInstallments,
        payments: payments.map((p) => ({ ...p, amount: Number(p.amount) })),
        debts: mappedInstallments.filter((i) => i.balance > 0).map((i) => ({ installmentId: i.id, saleNumber: i.saleNumber, number: i.number, dueDate: i.dueDate, balance: i.balance, currency: i.currency, status: i.status })),
      },
    };
  }

  // Infraestructura admin: generar/regenerar código (se devuelve solo una vez)
  async generateAccessCode(clientId: string, actorUserId: string, ip?: string | null, ua?: string | null) {
    const client = await this.prisma.client.findUnique({ where: { id: clientId } });
    if (!client) throw new UnauthorizedException('Cliente no encontrado.');

    // Generar código único (verificar colisión por hash)
    let code = '';
    for (let i = 0; i < 20; i++) {
      const candidate = generateClientAccessCode();
      const hash = this.hashAccessCode(candidate);
      const exists = await this.prisma.client.findFirst({ where: { accessCodeHash: hash } });
      if (!exists) { code = candidate; break; }
    }
    if (!code) throw new Error('No se pudo generar un código único.');

    await this.prisma.$transaction([
      this.prisma.client.update({
        where: { id: clientId },
        data: {
          accessCodeHash: this.hashAccessCode(code),
          accessCodeActive: true,
          accessCodeVersion: { increment: 1 },
          accessCodeLastGeneratedAt: new Date(),
          accessCodeFailedAttempts: 0,
          accessCodeLockedUntil: null,
        },
      }),
      this.prisma.clientSession.updateMany({
        where: { clientId, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);

    await this.audit.log({
      actorUserId,
      actorType: 'ADMIN_USER',
      action: 'CLIENT_ACCESS_CODE_REGENERATED',
      entityType: 'Client',
      entityId: clientId,
      summary: 'Se generó/regeneró el código de acceso del portal para un cliente.',
      metadata: { accessCodeVersionIncremented: true },
      ipAddress: ip,
      userAgent: ua,
    });

    // IMPORTANTE: el código se devuelve una sola vez. No se guarda en texto plano.
    return { clientId, code };
  }

  private setCookies(res: Response, sessionToken: string, csrfToken: string, expiresAt: Date) {
    const cookieName = process.env.CLIENT_SESSION_COOKIE || 'sfm_client_session';
    const csrfName = process.env.CSRF_COOKIE || 'sfm_csrf';
    const base = getCookieBaseOptions();
    res.cookie(cookieName, sessionToken, { ...base, expires: expiresAt });
    // CSRF para portal: misma cookie de nombre pero distinta sesión; para evitar colisión con admin
    // usamos un nombre separado.
    res.cookie(`${csrfName}_client`, csrfToken, { ...base, httpOnly: false, expires: expiresAt });
  }

  private clearCookies(res: Response) {
    const cookieName = process.env.CLIENT_SESSION_COOKIE || 'sfm_client_session';
    const csrfName = process.env.CSRF_COOKIE || 'sfm_csrf';
    const base = getCookieBaseOptions();
    res.clearCookie(cookieName, base);
    res.clearCookie(`${csrfName}_client`, { ...base, httpOnly: false });
  }

  private serializeClient(client: any) {
    return {
      id: client.id,
      publicCode: client.publicCode,
      firstName: client.firstName,
      lastName: client.lastName,
      documentNumber: client.documentNumber,
      phone: client.phone,
      address: client.address,
      status: client.status,
      createdAt: client.createdAt,
    };
  }
}
