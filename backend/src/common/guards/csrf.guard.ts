import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Request } from 'express';
import { hashToken } from '../security/token.util';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

@Injectable()
export class CsrfGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<Request & { adminUser?: any }>();
    if (SAFE_METHODS.has(req.method.toUpperCase())) return true;

    // Solo aplica cuando hay sesión admin autenticada.
    const adminUser = req.adminUser;
    if (!adminUser) return true;

    const headerToken = req.header('x-csrf-token');
    if (!headerToken) {
      throw new ForbiddenException('Token CSRF faltante.');
    }
    const headerHash = hashToken(headerToken);
    if (headerHash !== adminUser.csrfTokenHash) {
      throw new ForbiddenException('Token CSRF inválido.');
    }
    return true;
  }
}
