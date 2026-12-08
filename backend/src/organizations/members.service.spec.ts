import {
  ConflictException,
  ForbiddenException,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { OrgContext } from '../auth/authenticated-request';
import { PrismaService } from '../prisma/prisma.service';
import { MembersService } from './members.service';

describe('MembersService', () => {
  const prisma = {
    role: { findUnique: jest.fn() },
    user: { findUnique: jest.fn() },
    organizationMember: { create: jest.fn(), findMany: jest.fn() },
  };
  const service = new MembersService(prisma as unknown as PrismaService);

  const orgAs = (roleKey: string): OrgContext => ({
    organizationId: 'o1',
    memberId: 'm1',
    roleKey,
    permissions: ['MEMBER_MANAGE'],
  });

  const target = {
    id: 'u2',
    email: 'c@example.com',
    fullName: 'C',
    status: 'ACTIVE',
  };

  beforeEach(() => {
    jest.resetAllMocks();
    prisma.role.findUnique.mockResolvedValue({ id: 'r-staff' });
    prisma.user.findUnique.mockResolvedValue(target);
    prisma.organizationMember.create.mockResolvedValue({
      id: 'm2',
      status: 'ACTIVE',
      createdAt: new Date(),
    });
  });

  describe('add', () => {
    it('lets an admin add a member with a non-owner role', async () => {
      const result = await service.add(orgAs('ADMIN'), {
        email: 'c@example.com',
        roleKey: 'WAREHOUSE_STAFF',
      });

      expect(result.role).toBe('WAREHOUSE_STAFF');
      expect(result.user).toEqual({
        id: 'u2',
        email: 'c@example.com',
        fullName: 'C',
      });
      expect(result.user).not.toHaveProperty('passwordHash');
    });

    it('forbids an admin from assigning the owner role', async () => {
      await expect(
        service.add(orgAs('ADMIN'), {
          email: 'c@example.com',
          roleKey: 'OWNER',
        }),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.role.findUnique).not.toHaveBeenCalled();
      expect(prisma.organizationMember.create).not.toHaveBeenCalled();
    });

    it('lets an owner assign the owner role', async () => {
      const result = await service.add(orgAs('OWNER'), {
        email: 'c@example.com',
        roleKey: 'OWNER',
      });
      expect(result.role).toBe('OWNER');
    });

    it('always uses the organization from the verified context', async () => {
      await service.add(orgAs('ADMIN'), {
        email: 'c@example.com',
        roleKey: 'WAREHOUSE_STAFF',
      });
      expect(prisma.organizationMember.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: { organizationId: 'o1', userId: 'u2', roleId: 'r-staff' },
        }),
      );
    });

    it('fails clearly when system roles are not seeded', async () => {
      prisma.role.findUnique.mockResolvedValue(null);
      await expect(
        service.add(orgAs('ADMIN'), {
          email: 'c@example.com',
          roleKey: 'WAREHOUSE_STAFF',
        }),
      ).rejects.toBeInstanceOf(InternalServerErrorException);
    });

    it('returns 404 for an unknown email', async () => {
      prisma.user.findUnique.mockResolvedValue(null);
      await expect(
        service.add(orgAs('ADMIN'), {
          email: 'nobody@example.com',
          roleKey: 'WAREHOUSE_STAFF',
        }),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.organizationMember.create).not.toHaveBeenCalled();
    });

    it('returns 404 for a disabled account', async () => {
      prisma.user.findUnique.mockResolvedValue({
        ...target,
        status: 'DISABLED',
      });
      await expect(
        service.add(orgAs('ADMIN'), {
          email: 'c@example.com',
          roleKey: 'WAREHOUSE_STAFF',
        }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('returns 409 when the user is already a member', async () => {
      prisma.organizationMember.create.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
          code: 'P2002',
          clientVersion: 'test',
        }),
      );
      await expect(
        service.add(orgAs('ADMIN'), {
          email: 'c@example.com',
          roleKey: 'WAREHOUSE_STAFF',
        }),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('does not hide unexpected database errors', async () => {
      prisma.organizationMember.create.mockRejectedValue(new Error('boom'));
      await expect(
        service.add(orgAs('ADMIN'), {
          email: 'c@example.com',
          roleKey: 'WAREHOUSE_STAFF',
        }),
      ).rejects.toThrow('boom');
    });
  });

  describe('list', () => {
    it('only lists members of the organization in the context', async () => {
      prisma.organizationMember.findMany.mockResolvedValue([]);
      await service.list(orgAs('ADMIN'));
      expect(prisma.organizationMember.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { organizationId: 'o1' } }),
      );
    });

    it('returns the system key as the role, or the name for custom roles', async () => {
      prisma.organizationMember.findMany.mockResolvedValue([
        {
          id: 'm1',
          status: 'ACTIVE',
          createdAt: new Date(),
          user: { id: 'u1', email: 'a@x.com', fullName: 'A' },
          role: { systemKey: 'OWNER', name: 'Owner' },
        },
        {
          id: 'm2',
          status: 'ACTIVE',
          createdAt: new Date(),
          user: { id: 'u2', email: 'b@x.com', fullName: 'B' },
          role: { systemKey: null, name: 'Custom role' },
        },
      ]);

      const result = await service.list(orgAs('ADMIN'));
      expect(result.map((m) => m.role)).toEqual(['OWNER', 'Custom role']);
    });
  });
});
