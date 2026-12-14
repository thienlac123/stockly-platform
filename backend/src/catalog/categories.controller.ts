import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiParam, ApiTags } from '@nestjs/swagger';
import type { OrgContext } from '../auth/authenticated-request';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentOrg } from '../rbac/current-org.decorator';
import { OrgAccessGuard } from '../rbac/org-access.guard';
import { RequirePermissions } from '../rbac/permissions.decorator';
import { PERMISSIONS } from '../rbac/rbac.constants';
import { CategoriesService } from './categories.service';
import { CategoryDto } from './dto/category.dto';

const idPipe = new ParseUUIDPipe({ errorHttpStatusCode: 404 });

@ApiTags('categories')
@ApiBearerAuth()
@ApiParam({ name: 'orgId', format: 'uuid', description: 'Organization ID' })
@UseGuards(JwtAuthGuard, OrgAccessGuard)
@Controller('organizations/:orgId/categories')
export class CategoriesController {
  constructor(private readonly categories: CategoriesService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.PRODUCT_VIEW)
  list(@CurrentOrg() org: OrgContext) {
    return this.categories.list(org.organizationId);
  }

  @Post()
  @RequirePermissions(PERMISSIONS.PRODUCT_CREATE)
  create(@CurrentOrg() org: OrgContext, @Body() dto: CategoryDto) {
    return this.categories.create(org.organizationId, dto);
  }

  @Patch(':id')
  @RequirePermissions(PERMISSIONS.PRODUCT_UPDATE)
  update(
    @CurrentOrg() org: OrgContext,
    @Param('id', idPipe) id: string,
    @Body() dto: CategoryDto,
  ) {
    return this.categories.update(org.organizationId, id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  @RequirePermissions(PERMISSIONS.PRODUCT_UPDATE)
  async remove(
    @CurrentOrg() org: OrgContext,
    @Param('id', idPipe) id: string,
  ): Promise<void> {
    await this.categories.remove(org.organizationId, id);
  }
}
