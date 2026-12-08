import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomBytes } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { SYSTEM_ROLES } from '../rbac/rbac.constants';
import { CreateOrganizationDto } from './dto/create-organization.dto';
import { isValidTimeZone, slugify } from './slug';

const MAX_SLUG_ATTEMPTS = 5;

function isSlugConflict(error: unknown): boolean {
  if (
    !(error instanceof Prisma.PrismaClientKnownRequestError) ||
    error.code !== 'P2002'
  ) {
    return false;
  }
  const target = error.meta?.target;
  return Array.isArray(target) && target.includes('slug');
}

@Injectable()
export class OrganizationsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(userId: string, dto: CreateOrganizationDto) {
    const timezone = dto.timezone ?? 'UTC';
    if (!isValidTimeZone(timezone)) {
      throw new BadRequestException('Invalid timezone');
    }

    const ownerRole = await this.prisma.role.findUnique({
      where: { systemKey: SYSTEM_ROLES.OWNER },
      select: { id: true },
    });
    if (!ownerRole) {
      throw new InternalServerErrorException('System roles are not seeded');
    }

    const base = slugify(dto.name);
    for (let attempt = 0; attempt < MAX_SLUG_ATTEMPTS; attempt++) {
      const slug =
        attempt === 0 ? base : `${base}-${randomBytes(3).toString('hex')}`;
      try {
        return await this.prisma.$transaction(async (tx) => {
          const org = await tx.organization.create({
            data: { name: dto.name, slug, timezone },
            select: {
              id: true,
              name: true,
              slug: true,
              timezone: true,
              createdAt: true,
            },
          });
          await tx.organizationMember.create({
            data: {
              organizationId: org.id,
              userId,
              roleId: ownerRole.id,
            },
          });
          return { ...org, role: SYSTEM_ROLES.OWNER };
        });
      } catch (error) {
        if (isSlugConflict(error)) continue;
        throw error;
      }
    }
    throw new InternalServerErrorException('Could not allocate a unique slug');
  }

  async listForUser(userId: string) {
    const memberships = await this.prisma.organizationMember.findMany({
      where: {
        userId,
        status: 'ACTIVE',
        organization: { status: 'ACTIVE' },
      },
      select: {
        organization: {
          select: { id: true, name: true, slug: true, timezone: true },
        },
        role: { select: { systemKey: true, name: true } },
      },
      orderBy: { createdAt: 'asc' },
    });

    return memberships.map((m) => ({
      ...m.organization,
      role: m.role.systemKey ?? m.role.name,
    }));
  }
}
