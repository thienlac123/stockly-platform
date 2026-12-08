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
import { ChangeMemberRoleDto } from './dto/change-member-role.dto';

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

  async changeRole(
    org: OrgContext,
    memberId: string,
    dto: ChangeMemberRoleDto,
  ) {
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

    return this.prisma.$transaction(async (tx) => {
      await this.lockOrganization(tx, org.organizationId);

      const member = await this.findMember(tx, org.organizationId, memberId);
      const currentKey = member.role.systemKey;

      if (currentKey === SYSTEM_ROLES.OWNER) {
        if (org.roleKey !== SYSTEM_ROLES.OWNER) {
          throw new ForbiddenException('Only an owner can change an owner');
        }
        if (dto.roleKey !== SYSTEM_ROLES.OWNER) {
          await this.assertAnotherOwnerExists(
            tx,
            org.organizationId,
            member.id,
          );
        }
      }

      if (currentKey !== dto.roleKey) {
        await tx.organizationMember.update({
          where: { id: member.id },
          data: { roleId: role.id },
        });
      }

      return { id: member.id, user: member.user, role: dto.roleKey };
    });
  }

  async remove(org: OrgContext, memberId: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await this.lockOrganization(tx, org.organizationId);

      const member = await this.findMember(tx, org.organizationId, memberId);

      if (member.role.systemKey === SYSTEM_ROLES.OWNER) {
        if (org.roleKey !== SYSTEM_ROLES.OWNER) {
          throw new ForbiddenException('Only an owner can remove an owner');
        }
        await this.assertAnotherOwnerExists(tx, org.organizationId, member.id);
      }

      await tx.organizationMember.delete({ where: { id: member.id } });
    });
  }

  // Khóa dòng tổ chức để các thay đổi về Owner chạy lần lượt, không song song.
  private async lockOrganization(
    tx: Prisma.TransactionClient,
    organizationId: string,
  ) {
    await tx.$queryRaw`SELECT id FROM organizations WHERE id = ${organizationId}::uuid FOR UPDATE`;
  }

  private async findMember(
    tx: Prisma.TransactionClient,
    organizationId: string,
    memberId: string,
  ) {
    const member = await tx.organizationMember.findFirst({
      // Bắt buộc kèm organizationId: memberId của tổ chức khác phải là 404.
      where: { id: memberId, organizationId },
      select: {
        id: true,
        role: { select: { systemKey: true } },
        user: { select: { id: true, email: true, fullName: true } },
      },
    });
    if (!member) {
      throw new NotFoundException('Member not found');
    }
    return member;
  }

  private async assertAnotherOwnerExists(
    tx: Prisma.TransactionClient,
    organizationId: string,
    excludingMemberId: string,
  ) {
    const others = await tx.organizationMember.count({
      where: {
        organizationId,
        id: { not: excludingMemberId },
        status: 'ACTIVE',
        role: { systemKey: SYSTEM_ROLES.OWNER },
      },
    });
    if (others === 0) {
      throw new ConflictException(
        'An organization must keep at least one owner',
      );
    }
  }
}
