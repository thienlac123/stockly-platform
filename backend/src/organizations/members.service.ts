import {
  ConflictException,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { OrgContext } from '../auth/authenticated-request';
import { PrismaService } from '../prisma/prisma.service';
import { SYSTEM_ROLES } from '../rbac/rbac.constants';
import { AddMemberDto } from './dto/add-member.dto';

@Injectable()
export class MembersService {
  constructor(private readonly prisma: PrismaService) {}

  async add(org: OrgContext, dto: AddMemberDto) {
    // Chỉ Owner mới được gán vai trò Owner.
    if (
      dto.roleKey === SYSTEM_ROLES.OWNER &&
      org.roleKey !== SYSTEM_ROLES.OWNER
    ) {
      throw new ForbiddenException('Only an owner can assign the owner role');
    }

    const role = await this.prisma.role.findUnique({
      where: { systemKey: dto.roleKey },
      select: { id: true },
    });
    if (!role) {
      throw new InternalServerErrorException('System roles are not seeded');
    }

    const target = await this.prisma.user.findUnique({
      where: { email: dto.email },
      select: { id: true, email: true, fullName: true, status: true },
    });
    if (!target || target.status !== 'ACTIVE') {
      throw new NotFoundException('User not found');
    }

    try {
      const member = await this.prisma.organizationMember.create({
        data: {
          organizationId: org.organizationId,
          userId: target.id,
          roleId: role.id,
        },
        select: { id: true, status: true, createdAt: true },
      });
      return {
        ...member,
        user: {
          id: target.id,
          email: target.email,
          fullName: target.fullName,
        },
        role: dto.roleKey,
      };
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException('User is already a member');
      }
      throw error;
    }
  }

  async list(org: OrgContext) {
    const members = await this.prisma.organizationMember.findMany({
      where: { organizationId: org.organizationId },
      select: {
        id: true,
        status: true,
        createdAt: true,
        user: { select: { id: true, email: true, fullName: true } },
        role: { select: { systemKey: true, name: true } },
      },
      orderBy: { createdAt: 'asc' },
      take: 200,
    });

    return members.map(({ role, ...rest }) => ({
      ...rest,
      role: role.systemKey ?? role.name,
    }));
  }
}