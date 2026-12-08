import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type {
  AuthenticatedRequest,
  OrgContext,
} from '../auth/authenticated-request';

export const CurrentOrg = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): OrgContext => {
    const req = ctx.switchToHttp().getRequest<AuthenticatedRequest>();
    return req.org as OrgContext;
  },
);
