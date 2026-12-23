import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Request } from 'express';
import { hashToken } from '../security/token.util';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

@Injectable()
export class ClientCsrfGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<Request & { clientUser?: any }>();
    if (SAFE_METHODS.has(req.method.toUpperCase())) return true;
    const clientUser = req.clientUser;
    if (!clientUser) return true;

    const headerToken = req.header('x-csrf-token');
    if (!headerToken) throw new ForbiddenException('Token CSRF faltante.');
    if (hashToken(headerToken) !== clientUser.csrfTokenHash) {
      throw new ForbiddenException('Token CSRF inválido.');
    }
    return true;
  }
}
