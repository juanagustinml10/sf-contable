import { createParamDecorator, ExecutionContext } from '@nestjs/common';

export interface ClientAuthUser {
  clientId: string;
  publicCode: string;
  firstName: string;
  lastName: string;
  sessionId: string;
  csrfTokenHash: string;
}

export const CurrentClient = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): ClientAuthUser | undefined => {
    const request = ctx.switchToHttp().getRequest();
    return request.clientUser;
  },
);
