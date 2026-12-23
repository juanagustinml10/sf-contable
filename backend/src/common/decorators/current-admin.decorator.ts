import { createParamDecorator, ExecutionContext } from '@nestjs/common';

export interface AdminAuthUser {
  id: string;
  name: string;
  email: string;
  roleCode: string;
  roleName: string;
  permissions: string[];
  sessionId: string;
}

export const CurrentAdmin = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AdminAuthUser | undefined => {
    const request = ctx.switchToHttp().getRequest();
    return request.adminUser;
  },
);
