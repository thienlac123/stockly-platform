import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { OrgContext } from '../auth/authenticated-request';
import { PrismaService } from '../prisma/prisma.service';
import { MembersService } from './members.service';

describe('MembersService (change role and remove)', () => {
  const tx = {
    $queryRaw: jest.fn(),
    organizationMember: {
      findFirst: jest.fn(),
      count: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
  };
  const prisma = {
    role: { findUnique: jest.fn() },
    $transaction: jest.fn(),
  };
  const service = new MembersService(prisma as unknown as PrismaService);

  const orgAs = (roleKey: string): OrgContext => ({
    organizationId: 'o1',
    memberId: 'm-actor',
    roleKey,
    permissions: ['MEMBER_MANAGE'],
  });

  const memberRow = (systemKey: string) => ({
    id: 'm2',
    role: { systemKey },
    user: { id: 'u2', email: 'c@example.com', fullName: 'C' },
  });

  beforeEach(() => {
    jest.resetAllMocks();
    prisma.role.findUnique.mockResolvedValue({ id: 'r-new' });
    prisma.$transaction.mockImplementation((cb: (t: typeof tx) => unknown) =>
      cb(tx),
    );
    tx.$queryRaw.mockResolvedValue([]);
    tx.organizationMember.update.mockResolvedValue({});
    tx.organizationMember.delete.mockResolvedValue({});
  });

  describe('changeRole', () => {
    it('forbids an admin from assigning the owner role, before any query', async () => {
      await expect(
        service.changeRole(orgAs('ADMIN'), 'm2', { roleKey: 'OWNER' }),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('locks the organization row before reading members', async () => {
      tx.organizationMember.findFirst.mockResolvedValue(
        memberRow('WAREHOUSE_STAFF'),
      );
      await service.changeRole(orgAs('ADMIN'), 'm2', {
        roleKey: 'WAREHOUSE_MANAGER',
      });

      const lockOrder = tx.$queryRaw.mock.invocationCallOrder[0];
      const readOrder =
        tx.organizationMember.findFirst.mock.invocationCallOrder[0];
      expect(lockOrder).toBeLessThan(readOrder);
    });

    it('looks the member up inside the organization from the context', async () => {
      tx.organizationMember.findFirst.mockResolvedValue(
        memberRow('WAREHOUSE_STAFF'),
      );
      await service.changeRole(orgAs('ADMIN'), 'm2', {
        roleKey: 'WAREHOUSE_MANAGER',
      });
      expect(tx.organizationMember.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 'm2', organizationId: 'o1' } }),
      );
    });

    it('returns 404 for a member that is not in this organization', async () => {
      tx.organizationMember.findFirst.mockResolvedValue(null);
      await expect(
        service.changeRole(orgAs('OWNER'), 'm2', { roleKey: 'ADMIN' }),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(tx.organizationMember.update).not.toHaveBeenCalled();
    });

    it('updates the role of a non-owner member', async () => {
      tx.organizationMember.findFirst.mockResolvedValue(
        memberRow('WAREHOUSE_STAFF'),
      );
      const result = await service.changeRole(orgAs('ADMIN'), 'm2', {
        roleKey: 'WAREHOUSE_MANAGER',
      });
      expect(tx.organizationMember.update).toHaveBeenCalledWith({
        where: { id: 'm2' },
        data: { roleId: 'r-new' },
      });
      expect(result.role).toBe('WAREHOUSE_MANAGER');
    });

    it('does not write when the role is unchanged', async () => {
      tx.organizationMember.findFirst.mockResolvedValue(
        memberRow('WAREHOUSE_STAFF'),
      );
      await service.changeRole(orgAs('ADMIN'), 'm2', {
        roleKey: 'WAREHOUSE_STAFF',
      });
      expect(tx.organizationMember.update).not.toHaveBeenCalled();
    });

    it('forbids an admin from changing an owner', async () => {
      tx.organizationMember.findFirst.mockResolvedValue(memberRow('OWNER'));
      await expect(
        service.changeRole(orgAs('ADMIN'), 'm2', {
          roleKey: 'WAREHOUSE_STAFF',
        }),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(tx.organizationMember.update).not.toHaveBeenCalled();
    });

    it('lets an owner demote another owner when one remains', async () => {
      tx.organizationMember.findFirst.mockResolvedValue(memberRow('OWNER'));
      tx.organizationMember.count.mockResolvedValue(1);
      await service.changeRole(orgAs('OWNER'), 'm2', { roleKey: 'ADMIN' });

      expect(tx.organizationMember.count).toHaveBeenCalledWith({
        where: {
          organizationId: 'o1',
          id: { not: 'm2' },
          status: 'ACTIVE',
          role: { systemKey: 'OWNER' },
        },
      });
      expect(tx.organizationMember.update).toHaveBeenCalledTimes(1);
    });

    it('refuses to demote the last owner', async () => {
      tx.organizationMember.findFirst.mockResolvedValue(memberRow('OWNER'));
      tx.organizationMember.count.mockResolvedValue(0);
      await expect(
        service.changeRole(orgAs('OWNER'), 'm2', { roleKey: 'ADMIN' }),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(tx.organizationMember.update).not.toHaveBeenCalled();
    });

    it('does not check for other owners when an owner stays an owner', async () => {
      tx.organizationMember.findFirst.mockResolvedValue(memberRow('OWNER'));
      await service.changeRole(orgAs('OWNER'), 'm2', { roleKey: 'OWNER' });
      expect(tx.organizationMember.count).not.toHaveBeenCalled();
    });
  });

  describe('remove', () => {
    it('returns 404 for a member that is not in this organization', async () => {
      tx.organizationMember.findFirst.mockResolvedValue(null);
      await expect(service.remove(orgAs('OWNER'), 'm2')).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(tx.organizationMember.delete).not.toHaveBeenCalled();
    });

    it('lets an admin remove a non-owner member', async () => {
      tx.organizationMember.findFirst.mockResolvedValue(
        memberRow('WAREHOUSE_STAFF'),
      );
      await service.remove(orgAs('ADMIN'), 'm2');
      expect(tx.organizationMember.delete).toHaveBeenCalledWith({
        where: { id: 'm2' },
      });
    });

    it('forbids an admin from removing an owner', async () => {
      tx.organizationMember.findFirst.mockResolvedValue(memberRow('OWNER'));
      await expect(service.remove(orgAs('ADMIN'), 'm2')).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      expect(tx.organizationMember.delete).not.toHaveBeenCalled();
    });

    it('refuses to remove the last owner', async () => {
      tx.organizationMember.findFirst.mockResolvedValue(memberRow('OWNER'));
      tx.organizationMember.count.mockResolvedValue(0);
      await expect(service.remove(orgAs('OWNER'), 'm2')).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(tx.organizationMember.delete).not.toHaveBeenCalled();
    });

    it('lets an owner remove another owner when one remains', async () => {
      tx.organizationMember.findFirst.mockResolvedValue(memberRow('OWNER'));
      tx.organizationMember.count.mockResolvedValue(1);
      await service.remove(orgAs('OWNER'), 'm2');
      expect(tx.organizationMember.delete).toHaveBeenCalledTimes(1);
    });
  });
});
