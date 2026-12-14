import { ConflictException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

// Chuyển lỗi của Prisma thành lỗi HTTP dễ hiểu; lỗi lạ được trả nguyên để không bị nuốt mất.
export function mapCatalogError(error: unknown, label: string): unknown {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    switch (error.code) {
      case 'P2002':
        return new ConflictException(`${label} name already exists`);
      case 'P2025':
        return new NotFoundException(`${label} not found`);
      case 'P2003':
        return new ConflictException(`${label} is in use`);
    }
  }
  return error;
}
