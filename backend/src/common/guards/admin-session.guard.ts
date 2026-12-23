import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Request } from 'express';
import { PrismaService } from '../prisma/prisma.service';
import { hashToken } from '../security/token.util';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';

@Injectable()
export class AdminSessionGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const req = context.switchToHttp().getRequest<Request & { adminUser?: any }>();
    const cookieName = process.env.ADMIN_SESSION_COOKIE || 'sfm_admin_session';
    const token = req.cookies?.[cookieName];
    if (!token || typeof token !== 'string') {
      throw new UnauthorizedException('Sesión no válida o no iniciada.');
    }

    const tokenHash = hashToken(token);
    const session = await this.prisma.session.findUnique({
      where: { tokenHash },
      include: {
        user: {
          include: {
            role: { include: { permissions: { include: { permission: true } } } },
          },
        },
      },
    });

    if (!session || session.revokedAt || session.expiresAt <= new Date()) {
      throw new UnauthorizedException('La sesión expiró o fue cerrada.');
    }
    if (session.user.status !== 'ACTIVE') {
      throw new UnauthorizedException('El usuario está inactivo.');
    }

    // Actualización de lastSeenAt (best effort)
    this.prisma.session.update({
      where: { id: session.id },
      data: { lastSeenAt: new Date() },
    }).catch(() => undefined);

    req.adminUser = {
      id: session.user.id,
      name: session.user.name,
      email: session.user.email,
      roleCode: session.user.role.code,
      roleName: session.user.role.name,
      permissions: session.user.role.permissions.map((rp) => rp.permission.code),
      sessionId: session.id,
      csrfTokenHash: session.csrfTokenHash,
    };

    return true;
  }
}
