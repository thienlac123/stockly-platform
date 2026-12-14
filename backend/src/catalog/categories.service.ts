import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { mapCatalogError } from './catalog-errors';
import { CategoryDto } from './dto/category.dto';
import { normalizeName, toNameKey } from './normalize';

const publicSelect = { id: true, name: true, createdAt: true } as const;

@Injectable()
export class CategoriesService {
  constructor(private readonly prisma: PrismaService) {}

  list(organizationId: string) {
    return this.prisma.category.findMany({
      where: { organizationId },
      select: publicSelect,
      orderBy: { nameKey: 'asc' },
      take: 500,
    });
  }

  async create(organizationId: string, dto: CategoryDto) {
    const name = normalizeName(dto.name);
    try {
      return await this.prisma.category.create({
        data: { organizationId, name, nameKey: toNameKey(name) },
        select: publicSelect,
      });
    } catch (error) {
      throw mapCatalogError(error, 'Category');
    }
  }

  async update(organizationId: string, id: string, dto: CategoryDto) {
    const name = normalizeName(dto.name);
    try {
      return await this.prisma.category.update({
        // Kèm organizationId: id của tổ chức khác sẽ không khớp (P2025 -> 404).
        where: { id, organizationId },
        data: { name, nameKey: toNameKey(name) },
        select: publicSelect,
      });
    } catch (error) {
      throw mapCatalogError(error, 'Category');
    }
  }

  async remove(organizationId: string, id: string): Promise<void> {
    try {
      await this.prisma.category.delete({ where: { id, organizationId } });
    } catch (error) {
      throw mapCatalogError(error, 'Category');
    }
  }
}
