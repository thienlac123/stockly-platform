import { ConflictException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { mapCatalogError } from './catalog-errors';

const prismaError = (code: string) =>
  new Prisma.PrismaClientKnownRequestError('boom', {
    code,
    clientVersion: 'test',
  });

describe('mapCatalogError', () => {
  it('maps a unique violation to a conflict', () => {
    const mapped = mapCatalogError(prismaError('P2002'), 'Category');
    expect(mapped).toBeInstanceOf(ConflictException);
    expect((mapped as Error).message).toBe('Category name already exists');
  });

  it('maps a missing record to not found', () => {
    const mapped = mapCatalogError(prismaError('P2025'), 'Unit');
    expect(mapped).toBeInstanceOf(NotFoundException);
    expect((mapped as Error).message).toBe('Unit not found');
  });

  it('maps a foreign key violation to "in use"', () => {
    const mapped = mapCatalogError(prismaError('P2003'), 'Category');
    expect(mapped).toBeInstanceOf(ConflictException);
    expect((mapped as Error).message).toBe('Category is in use');
  });

  it('returns unknown Prisma errors untouched', () => {
    const error = prismaError('P9999');
    expect(mapCatalogError(error, 'Unit')).toBe(error);
  });

  it('returns non-Prisma errors untouched', () => {
    const error = new Error('connection lost');
    expect(mapCatalogError(error, 'Unit')).toBe(error);
  });
});
