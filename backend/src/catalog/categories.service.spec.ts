import { ConflictException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CategoriesService } from './categories.service';

const prismaError = (code: string) =>
  new Prisma.PrismaClientKnownRequestError('boom', {
    code,
    clientVersion: 'test',
  });

describe('CategoriesService', () => {
  const prisma = {
    category: {
      findMany: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
  };
  const service = new CategoriesService(prisma as unknown as PrismaService);

  beforeEach(() => {
    jest.resetAllMocks();
  });

  it('lists only the categories of the given organization', async () => {
    prisma.category.findMany.mockResolvedValue([]);
    await service.list('o1');
    expect(prisma.category.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { organizationId: 'o1' } }),
    );
  });

  it('stores the cleaned name and a lowercase key', async () => {
    prisma.category.create.mockResolvedValue({ id: 'c1' });
    await service.create('o1', { name: '  Fashion   Style ' });
    expect(prisma.category.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          organizationId: 'o1',
          name: 'Fashion Style',
          nameKey: 'fashion style',
        },
      }),
    );
  });

  it('turns a duplicate name into a conflict', async () => {
    prisma.category.create.mockRejectedValue(prismaError('P2002'));
    await expect(
      service.create('o1', { name: 'Fashion' }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('does not hide unexpected database errors', async () => {
    prisma.category.create.mockRejectedValue(new Error('connection lost'));
    await expect(service.create('o1', { name: 'Fashion' })).rejects.toThrow(
      'connection lost',
    );
  });

  it('updates only inside the organization from the context', async () => {
    prisma.category.update.mockResolvedValue({ id: 'c1' });
    await service.update('o1', 'c1', { name: 'Food' });
    expect(prisma.category.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'c1', organizationId: 'o1' },
        data: { name: 'Food', nameKey: 'food' },
      }),
    );
  });

  it('returns 404 when updating a category outside the organization', async () => {
    prisma.category.update.mockRejectedValue(prismaError('P2025'));
    await expect(
      service.update('o1', 'c1', { name: 'Food' }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('deletes only inside the organization from the context', async () => {
    prisma.category.delete.mockResolvedValue({});
    await service.remove('o1', 'c1');
    expect(prisma.category.delete).toHaveBeenCalledWith({
      where: { id: 'c1', organizationId: 'o1' },
    });
  });

  it('refuses to delete a category that is in use', async () => {
    prisma.category.delete.mockRejectedValue(prismaError('P2003'));
    await expect(service.remove('o1', 'c1')).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it('returns 404 when deleting a category outside the organization', async () => {
    prisma.category.delete.mockRejectedValue(prismaError('P2025'));
    await expect(service.remove('o1', 'c1')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});
