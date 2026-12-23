import {
  Injectable,
  UnauthorizedException,
  BadRequestException,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { PrismaService } from '../../common/prisma/prisma.service';
import { verifyPassword } from '../../common/security/password.service';
import { generateOpaqueToken, hashToken, generateCsrfToken } from '../../common/security/token.util';
import { AuditService } from '../audit/audit.service';

const MAX_ATTEMPTS_DEFAULT = 5;
const LOCK_MINUTES_DEFAULT = 15;
const SESSION_TTL_HOURS_DEFAULT = 8;

function getCookieBaseOptions() {
  const isProd = process.env.NODE_ENV === 'production';
  return {
    httpOnly: true as const,
    secure: isProd,
    sameSite: 'lax' as const,
    path: '/',
  };
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private getSessionTtlMs() {
    const hours = Number(process.env.ADMIN_SESSION_TTL_HOURS || SESSION_TTL_HOURS_DEFAULT);
    return hours * 60 * 60 * 1000;
  }

  private getMaxAttempts() {
    return Number(process.env.ADMIN_LOGIN_MAX_ATTEMPTS || MAX_ATTEMPTS_DEFAULT);
  }

  private getLockMs() {
    const mins = Number(process.env.ADMIN_LOGIN_LOCK_MINUTES || LOCK_MINUTES_DEFAULT);
    return mins * 60 * 1000;
  }

  async login(emailRaw: string, password: string, req: Request, res: Response) {
    const email = emailRaw.trim().toLowerCase();
    const user = await this.prisma.user.findUnique({
      where: { email },
      include: { role: { include: { permissions: { include: { permission: true } } } } },
    });

    const ip = req.ip;
    const userAgent = req.header('user-agent') || null;

    if (!user) {
      await this.audit.log({
        actorType: 'SYSTEM',
        action: 'AUTH_LOGIN_FAILED',
        entityType: 'User',
        summary: `Intento de inicio de sesión fallido para correo no registrado: ${email}`,
        metadata: { email },
        ipAddress: ip,
        userAgent,
      });
      throw new UnauthorizedException('Correo o contraseña incorrectos.');
    }

    if (user.status !== 'ACTIVE') {
      await this.audit.log({
        actorUserId: user.id,
        actorType: 'ADMIN_USER',
        action: 'AUTH_LOGIN_FAILED',
        entityType: 'User',
        entityId: user.id,
        summary: 'Intento de inicio de sesión con usuario inactivo.',
        ipAddress: ip,
        userAgent,
      });
      throw new UnauthorizedException('El usuario está inactivo. Contactá al administrador.');
    }

    if (user.lockedUntil && user.lockedUntil > new Date()) {
      throw new UnauthorizedException('La cuenta está bloqueada temporalmente por intentos fallidos. Intentá más tarde.');
    }

    const ok = await verifyPassword(password, user.passwordHash);
    if (!ok) {
      const attempts = user.failedLoginAttempts + 1;
      const max = this.getMaxAttempts();
      const lockUntil = attempts >= max ? new Date(Date.now() + this.getLockMs()) : null;
      await this.prisma.user.update({
        where: { id: user.id },
        data: { failedLoginAttempts: attempts >= max ? 0 : attempts, lockedUntil: lockUntil },
      });
      await this.audit.log({
        actorUserId: user.id,
        actorType: 'ADMIN_USER',
        action: 'AUTH_LOGIN_FAILED',
        entityType: 'User',
        entityId: user.id,
        summary: 'Intento de inicio de sesión con contraseña incorrecta.',
        metadata: { attempts, locked: Boolean(lockUntil) },
        ipAddress: ip,
        userAgent,
      });
      throw new UnauthorizedException('Correo o contraseña incorrectos.');
    }

    const sessionToken = generateOpaqueToken();
    const csrfToken = generateCsrfToken();
    const expiresAt = new Date(Date.now() + this.getSessionTtlMs());

    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: user.id },
        data: { failedLoginAttempts: 0, lockedUntil: null, lastLoginAt: new Date() },
      }),
      this.prisma.session.create({
        data: {
          userId: user.id,
          tokenHash: hashToken(sessionToken),
          csrfTokenHash: hashToken(csrfToken),
          expiresAt,
          ipAddress: ip,
          userAgent,
        },
      }),
    ]);

    await this.audit.log({
      actorUserId: user.id,
      actorType: 'ADMIN_USER',
      action: 'AUTH_LOGIN_SUCCESS',
      entityType: 'Session',
      summary: 'Inicio de sesión administrativo exitoso.',
      ipAddress: ip,
      userAgent,
    });

    this.setSessionCookies(res, sessionToken, csrfToken, expiresAt);
    return { user: this.serializeUser(user), csrfToken };
  }

  async logout(req: Request, res: Response) {
    const cookieName = process.env.ADMIN_SESSION_COOKIE || 'sfm_admin_session';
    const token = req.cookies?.[cookieName];
    if (token) {
      const tokenHash = hashToken(token);
      const session = await this.prisma.session.findUnique({ where: { tokenHash } });
      if (session && !session.revokedAt) {
        await this.prisma.session.update({ where: { id: session.id }, data: { revokedAt: new Date() } });
        await this.audit.log({
          actorUserId: session.userId,
          actorType: 'ADMIN_USER',
          action: 'AUTH_LOGOUT',
          entityType: 'Session',
          entityId: session.id,
          summary: 'Cierre de sesión administrativo.',
          ipAddress: req.ip,
          userAgent: req.header('user-agent') || null,
        });
      }
    }
    this.clearSessionCookies(res);
    return { ok: true };
  }

  async me(adminUser: any, req: Request, res: Response) {
    // Re-emite cookie CSRF si el cliente la perdió (para recargas).
    // El token plano no se almacena; generamos uno nuevo rotando el hash de sesión.
    const cookieName = process.env.ADMIN_SESSION_COOKIE || 'sfm_admin_session';
    const token = req.cookies?.[cookieName];
    const csrfCookieName = process.env.CSRF_COOKIE || 'sfm_csrf';
    let csrfToken = req.cookies?.[csrfCookieName];

    if (token && !csrfToken) {
      csrfToken = generateCsrfToken();
      const session = await this.prisma.session.findUnique({ where: { tokenHash: hashToken(token) } });
      if (session && !session.revokedAt && session.expiresAt > new Date()) {
        await this.prisma.session.update({
          where: { id: session.id },
          data: { csrfTokenHash: hashToken(csrfToken) },
        });
        const isProd = process.env.NODE_ENV === 'production';
        res.cookie(csrfCookieName, csrfToken, {
          httpOnly: false,
          secure: isProd,
          sameSite: 'lax',
          path: '/',
          expires: session.expiresAt,
        });
      }
    }

    const user = await this.prisma.user.findUnique({
      where: { id: adminUser.id },
      include: { role: { include: { permissions: { include: { permission: true } } } } },
    });
    if (!user) throw new UnauthorizedException('Sesión no válida.');
    return { user: this.serializeUser(user), csrfToken: csrfToken || null };
  }

  private setSessionCookies(res: Response, sessionToken: string, csrfToken: string, expiresAt: Date) {
    const cookieName = process.env.ADMIN_SESSION_COOKIE || 'sfm_admin_session';
    const csrfName = process.env.CSRF_COOKIE || 'sfm_csrf';
    const base = getCookieBaseOptions();
    res.cookie(cookieName, sessionToken, { ...base, expires: expiresAt });
    res.cookie(csrfName, csrfToken, { ...base, httpOnly: false, expires: expiresAt });
  }

  private clearSessionCookies(res: Response) {
    const cookieName = process.env.ADMIN_SESSION_COOKIE || 'sfm_admin_session';
    const csrfName = process.env.CSRF_COOKIE || 'sfm_csrf';
    const base = getCookieBaseOptions();
    res.clearCookie(cookieName, base);
    res.clearCookie(csrfName, { ...base, httpOnly: false });
  }

  private serializeUser(user: any) {
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      status: user.status,
      role: {
        code: user.role.code,
        name: user.role.name,
      },
      permissions: user.role.permissions.map((rp: any) => rp.permission.code),
    };
  }
}
