import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Request } from 'express';
import { PrismaService } from '../prisma/prisma.service';
import { hashToken } from '../security/token.util';

@Injectable()
export class ClientSessionGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<Request & { clientUser?: any }>();
    const cookieName = process.env.CLIENT_SESSION_COOKIE || 'sfm_client_session';
    const token = req.cookies?.[cookieName];
    if (!token || typeof token !== 'string') {
      throw new UnauthorizedException('Sesión no válida o no iniciada.');
    }

    const tokenHash = hashToken(token);
    const session = await this.prisma.clientSession.findUnique({
      where: { tokenHash },
      include: { client: true },
    });

    if (!session || session.revokedAt || session.expiresAt <= new Date()) {
      throw new UnauthorizedException('La sesión expiró o fue cerrada.');
    }
    if (session.client.status !== 'ACTIVE') {
      throw new UnauthorizedException('El cliente está inactivo.');
    }

    this.prisma.clientSession.update({
      where: { id: session.id },
      data: { lastSeenAt: new Date() },
    }).catch(() => undefined);

    req.clientUser = {
      clientId: session.client.id,
      publicCode: session.client.publicCode,
      firstName: session.client.firstName,
      lastName: session.client.lastName,
      sessionId: session.id,
      csrfTokenHash: session.csrfTokenHash,
    };

    return true;
  }
}
