import {
  BadRequestException,
  InternalServerErrorException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { OrganizationsService } from './organizations.service';

describe('OrganizationsService', () => {
  const tx = {
    organization: { create: jest.fn() },
    organizationMember: { create: jest.fn() },
  };
  const prisma = {
    role: { findUnique: jest.fn() },
    organizationMember: { findMany: jest.fn() },
    $transaction: jest.fn(),
  };
  const service = new OrganizationsService(prisma as unknown as PrismaService);

  const org = {
    id: 'o1',
    name: 'Cửa hàng Minh',
    slug: 'cua-hang-minh',
    timezone: 'UTC',
    createdAt: new Date(),
  };

  const slugConflict = () =>
    new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
      code: 'P2002',
      clientVersion: 'test',
      meta: { target: ['slug'] },
    });

  beforeEach(() => {
    jest.resetAllMocks();
    prisma.role.findUnique.mockResolvedValue({ id: 'r-owner' });
    prisma.$transaction.mockImplementation((cb: (t: typeof tx) => unknown) =>
      cb(tx),
    );
    tx.organization.create.mockResolvedValue(org);
    tx.organizationMember.create.mockResolvedValue({});
  });

  describe('create', () => {
    it('creates the organization and an owner membership in one transaction', async () => {
      const result = await service.create('u1', { name: 'Cửa hàng Minh' });

      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      expect(tx.organization.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: {
            name: 'Cửa hàng Minh',
            slug: 'cua-hang-minh',
            timezone: 'UTC',
          },
        }),
      );
      expect(tx.organizationMember.create).toHaveBeenCalledWith({
        data: { organizationId: 'o1', userId: 'u1', roleId: 'r-owner' },
      });
      expect(result.role).toBe('OWNER');
    });

    it('rejects an invalid time zone before writing anything', async () => {
      await expect(
        service.create('u1', { name: 'X', timezone: 'Mars/Phobos' }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('fails clearly when system roles have not been seeded', async () => {
      prisma.role.findUnique.mockResolvedValue(null);
      await expect(service.create('u1', { name: 'X' })).rejects.toBeInstanceOf(
        InternalServerErrorException,
      );
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('retries with a random suffix when the slug is taken', async () => {
      tx.organization.create
        .mockRejectedValueOnce(slugConflict())
        .mockResolvedValueOnce(org);

      await service.create('u1', { name: 'Cửa hàng Minh' });

      expect(tx.organization.create).toHaveBeenCalledTimes(2);
      const second = tx.organization.create.mock.calls[1][0] as {
        data: { slug: string };
      };
      expect(second.data.slug).toMatch(/^cua-hang-minh-[0-9a-f]{6}$/);
    });

    it('does not retry on unrelated errors', async () => {
      tx.organization.create.mockRejectedValue(new Error('boom'));
      await expect(service.create('u1', { name: 'X' })).rejects.toThrow('boom');
      expect(tx.organization.create).toHaveBeenCalledTimes(1);
    });

    it('gives up after five slug conflicts', async () => {
      tx.organization.create.mockRejectedValue(slugConflict());
      await expect(service.create('u1', { name: 'X' })).rejects.toBeInstanceOf(
        InternalServerErrorException,
      );
      expect(tx.organization.create).toHaveBeenCalledTimes(5);
    });
  });

  describe('listForUser', () => {
    it('lists only active memberships of active organizations', async () => {
      prisma.organizationMember.findMany.mockResolvedValue([]);
      await service.listForUser('u1');
      expect(prisma.organizationMember.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            userId: 'u1',
            status: 'ACTIVE',
            organization: { status: 'ACTIVE' },
          },
        }),
      );
    });

    it('returns the system key as the role, or the name for custom roles', async () => {
      prisma.organizationMember.findMany.mockResolvedValue([
        {
          organization: { id: 'o1', name: 'A', slug: 'a', timezone: 'UTC' },
          role: { systemKey: 'OWNER', name: 'Owner' },
        },
        {
          organization: { id: 'o2', name: 'B', slug: 'b', timezone: 'UTC' },
          role: { systemKey: null, name: 'Custom role' },
        },
      ]);

      const result = await service.listForUser('u1');
      expect(result.map((o) => o.role)).toEqual(['OWNER', 'Custom role']);
    });
  });
});
