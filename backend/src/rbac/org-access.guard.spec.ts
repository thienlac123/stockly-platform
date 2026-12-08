import {
  ExecutionContext,
  ForbiddenException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthenticatedRequest } from '../auth/authenticated-request';
import { PrismaService } from '../prisma/prisma.service';
import { OrgAccessGuard } from './org-access.guard';

const ORG_ID = 'bc7c846e-62b6-4a2d-ad20-680c1c26ade6';

describe('OrgAccessGuard', () => {
  const prisma = { organizationMember: { findFirst: jest.fn() } };
  const reflector = { getAllAndOverride: jest.fn() };
  const guard = new OrgAccessGuard(
    prisma as unknown as PrismaService,
    reflector as unknown as Reflector,
  );

  const contextFor = (req: Partial<AuthenticatedRequest>) =>
    ({
      switchToHttp: () => ({ getRequest: () => req }),
      getHandler: () => ({}),
      getClass: () => class Dummy {},
    }) as unknown as ExecutionContext;

  const request = (
    override: Partial<AuthenticatedRequest> = {},
  ): Partial<AuthenticatedRequest> => ({
    user: { id: 'u1' },
    params: { orgId: ORG_ID },
    ...override,
  });

  const membership = (codes: string[], systemKey: string | null = 'ADMIN') => ({
    id: 'm1',
    role: {
      systemKey,
      permissions: codes.map((code) => ({ permission: { code } })),
    },
  });

  beforeEach(() => {
    jest.resetAllMocks();
    reflector.getAllAndOverride.mockReturnValue([]);
  });

  it('rejects a request that was not authenticated first', async () => {
    await expect(
      guard.canActivate(contextFor({ params: { orgId: ORG_ID } })),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(prisma.organizationMember.findFirst).not.toHaveBeenCalled();
  });

  it('returns 404 for an organization id that is not a UUID, without querying', async () => {
    await expect(
      guard.canActivate(contextFor(request({ params: { orgId: 'abc' } }))),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.organizationMember.findFirst).not.toHaveBeenCalled();
  });

  it('returns 404 (not 403) for a user who is not a member', async () => {
    prisma.organizationMember.findFirst.mockResolvedValue(null);
    await expect(
      guard.canActivate(contextFor(request())),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('scopes the membership lookup to the URL organization and the token user', async () => {
    prisma.organizationMember.findFirst.mockResolvedValue(membership([]));
    await guard.canActivate(contextFor(request()));

    expect(prisma.organizationMember.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          organizationId: ORG_ID,
          userId: 'u1',
          status: 'ACTIVE',
          organization: { status: 'ACTIVE' },
        },
      }),
    );
  });

  it('attaches the organization context to the request', async () => {
    prisma.organizationMember.findFirst.mockResolvedValue(
      membership(['PRODUCT_VIEW', 'INVENTORY_VIEW'], 'WAREHOUSE_STAFF'),
    );
    const req = request();

    await expect(guard.canActivate(contextFor(req))).resolves.toBe(true);
    expect(req.org).toEqual({
      organizationId: ORG_ID,
      memberId: 'm1',
      roleKey: 'WAREHOUSE_STAFF',
      permissions: ['PRODUCT_VIEW', 'INVENTORY_VIEW'],
    });
  });

  it('allows a member when no permission is required', async () => {
    prisma.organizationMember.findFirst.mockResolvedValue(membership([]));
    await expect(guard.canActivate(contextFor(request()))).resolves.toBe(true);
  });

  it('returns 403 for a member who lacks the required permission', async () => {
    reflector.getAllAndOverride.mockReturnValue(['MEMBER_MANAGE']);
    prisma.organizationMember.findFirst.mockResolvedValue(
      membership(['PRODUCT_VIEW'], 'WAREHOUSE_STAFF'),
    );
    await expect(
      guard.canActivate(contextFor(request())),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('allows a member who has the required permission', async () => {
    reflector.getAllAndOverride.mockReturnValue(['MEMBER_MANAGE']);
    prisma.organizationMember.findFirst.mockResolvedValue(
      membership(['MEMBER_MANAGE']),
    );
    await expect(guard.canActivate(contextFor(request()))).resolves.toBe(true);
  });

  it('requires every listed permission, not just one', async () => {
    reflector.getAllAndOverride.mockReturnValue([
      'MEMBER_MANAGE',
      'AUDIT_LOG_VIEW',
    ]);
    prisma.organizationMember.findFirst.mockResolvedValue(
      membership(['MEMBER_MANAGE']),
    );
    await expect(
      guard.canActivate(contextFor(request())),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});
