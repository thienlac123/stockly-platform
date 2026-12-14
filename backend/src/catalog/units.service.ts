import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { mapCatalogError } from './catalog-errors';
import { CreateUnitDto, UpdateUnitDto } from './dto/unit.dto';
import { normalizeName, toNameKey } from './normalize';

const publicSelect = {
  id: true,
  name: true,
  abbreviation: true,
  createdAt: true,
} as const;

@Injectable()
export class UnitsService {
  constructor(private readonly prisma: PrismaService) {}

  list(organizationId: string) {
    return this.prisma.unit.findMany({
      where: { organizationId },
      select: publicSelect,
      orderBy: { nameKey: 'asc' },
      take: 500,
    });
  }

  async create(organizationId: string, dto: CreateUnitDto) {
    const name = normalizeName(dto.name);
    try {
      return await this.prisma.unit.create({
        data: {
          organizationId,
          name,
          nameKey: toNameKey(name),
          abbreviation: normalizeName(dto.abbreviation),
        },
        select: publicSelect,
      });
    } catch (error) {
      throw mapCatalogError(error, 'Unit');
    }
  }

  async update(organizationId: string, id: string, dto: UpdateUnitDto) {
    if (dto.name === undefined && dto.abbreviation === undefined) {
      throw new BadRequestException('Nothing to update');
    }

    const data: Prisma.UnitUpdateInput = {};
    if (dto.name !== undefined) {
      const name = normalizeName(dto.name);
      data.name = name;
      data.nameKey = toNameKey(name);
    }
    if (dto.abbreviation !== undefined) {
      data.abbreviation = normalizeName(dto.abbreviation);
    }

    try {
      return await this.prisma.unit.update({
        where: { id, organizationId },
        data,
        select: publicSelect,
      });
    } catch (error) {
      throw mapCatalogError(error, 'Unit');
    }
  }

  async remove(organizationId: string, id: string): Promise<void> {
    try {
      await this.prisma.unit.delete({ where: { id, organizationId } });
    } catch (error) {
      throw mapCatalogError(error, 'Unit');
    }
  }
}
