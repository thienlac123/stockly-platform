import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { AuthenticatedRequest } from '../auth/authenticated-request';
import { PrismaService } from '../prisma/prisma.service';
import { PERMISSIONS_KEY } from './permissions.decorator';
import type { PermissionCode } from './rbac.constants';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

@Injectable()
export class OrgAccessGuard implements CanActivate {
  constructor(
    private readonly prisma: PrismaService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!req.user) {
      // JwtAuthGuard phải chạy trước guard này.
      throw new UnauthorizedException('Missing access token');
    }

    const orgId: unknown = req.params?.orgId;
    if (typeof orgId !== 'string' || !UUID_PATTERN.test(orgId)) {
      throw new NotFoundException('Organization not found');
    }

    const membership = await this.prisma.organizationMember.findFirst({
      where: {
        organizationId: orgId,
        userId: req.user.id,
        status: 'ACTIVE',
        organization: { status: 'ACTIVE' },
      },
      select: {
        id: true,
        role: {
          select: {
            systemKey: true,
            permissions: {
              select: { permission: { select: { code: true } } },
            },
          },
        },
      },
    });

    // Không phải thành viên: trả 404 để không lộ việc tổ chức có tồn tại.
    if (!membership) {
      throw new NotFoundException('Organization not found');
    }

    const permissions = membership.role.permissions.map(
      (rp) => rp.permission.code,
    );
    req.org = {
      organizationId: orgId,
      memberId: membership.id,
      roleKey: membership.role.systemKey,
      permissions,
    };

    const required =
      this.reflector.getAllAndOverride<PermissionCode[]>(PERMISSIONS_KEY, [
        context.getHandler(),
        context.getClass(),
      ]) ?? [];

    if (!required.every((code) => permissions.includes(code))) {
      throw new ForbiddenException('Insufficient permissions');
    }
    return true;
  }
}
