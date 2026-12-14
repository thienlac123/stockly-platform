import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { UnitsService } from './units.service';

const prismaError = (code: string) =>
  new Prisma.PrismaClientKnownRequestError('boom', {
    code,
    clientVersion: 'test',
  });

describe('UnitsService', () => {
  const prisma = {
    unit: {
      findMany: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
  };
  const service = new UnitsService(prisma as unknown as PrismaService);

  beforeEach(() => {
    jest.resetAllMocks();
  });

  it('lists only the units of the given organization', async () => {
    prisma.unit.findMany.mockResolvedValue([]);
    await service.list('o1');
    expect(prisma.unit.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { organizationId: 'o1' } }),
    );
  });

  it('stores the cleaned name, a lowercase key and the abbreviation', async () => {
    prisma.unit.create.mockResolvedValue({ id: 'u1' });
    await service.create('o1', { name: ' Kilogram ', abbreviation: ' kg ' });
    expect(prisma.unit.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          organizationId: 'o1',
          name: 'Kilogram',
          nameKey: 'kilogram',
          abbreviation: 'kg',
        },
      }),
    );
  });

  it('turns a duplicate name into a conflict', async () => {
    prisma.unit.create.mockRejectedValue(prismaError('P2002'));
    await expect(
      service.create('o1', { name: 'Kilogram', abbreviation: 'kg' }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('rejects an update with nothing to change, without touching the database', async () => {
    await expect(service.update('o1', 'u1', {})).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(prisma.unit.update).not.toHaveBeenCalled();
  });

  it('updates only the abbreviation and leaves the name key alone', async () => {
    prisma.unit.update.mockResolvedValue({ id: 'u1' });
    await service.update('o1', 'u1', { abbreviation: 'KG' });
    expect(prisma.unit.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'u1', organizationId: 'o1' },
        data: { abbreviation: 'KG' },
      }),
    );
  });

  it('updates the name together with its key', async () => {
    prisma.unit.update.mockResolvedValue({ id: 'u1' });
    await service.update('o1', 'u1', { name: 'Gram' });
    expect(prisma.unit.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { name: 'Gram', nameKey: 'gram' } }),
    );
  });

  it('returns 404 when updating a unit outside the organization', async () => {
    prisma.unit.update.mockRejectedValue(prismaError('P2025'));
    await expect(
      service.update('o1', 'u1', { name: 'Gram' }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('deletes only inside the organization from the context', async () => {
    prisma.unit.delete.mockResolvedValue({});
    await service.remove('o1', 'u1');
    expect(prisma.unit.delete).toHaveBeenCalledWith({
      where: { id: 'u1', organizationId: 'o1' },
    });
  });

  it('refuses to delete a unit that is in use', async () => {
    prisma.unit.delete.mockRejectedValue(prismaError('P2003'));
    await expect(service.remove('o1', 'u1')).rejects.toBeInstanceOf(
      ConflictException,
    );
  });
});
