import type { Request } from 'express';

export interface AuthUser {
  id: string;
}

export interface OrgContext {
  organizationId: string;
  memberId: string;
  roleKey: string | null;
  permissions: string[];
}

export interface AuthenticatedRequest extends Request {
  user?: AuthUser;
  org?: OrgContext;
}
