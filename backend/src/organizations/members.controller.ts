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
import { AddMemberDto } from './dto/add-member.dto';
import { ChangeMemberRoleDto } from './dto/change-member-role.dto';
import { MembersService } from './members.service';

const memberIdPipe = new ParseUUIDPipe({ errorHttpStatusCode: 404 });

@ApiTags('members')
@ApiBearerAuth()
@ApiParam({ name: 'orgId', format: 'uuid', description: 'Organization ID' })
@UseGuards(JwtAuthGuard, OrgAccessGuard)
@RequirePermissions(PERMISSIONS.MEMBER_MANAGE)
@Controller('organizations/:orgId/members')
export class MembersController {
  constructor(private readonly members: MembersService) {}

  @Post()
  add(@CurrentOrg() org: OrgContext, @Body() dto: AddMemberDto) {
    return this.members.add(org, dto);
  }

  @Get()
  list(@CurrentOrg() org: OrgContext) {
    return this.members.list(org);
  }

  @Patch(':memberId')
  changeRole(
    @CurrentOrg() org: OrgContext,
    @Param('memberId', memberIdPipe) memberId: string,
    @Body() dto: ChangeMemberRoleDto,
  ) {
    return this.members.changeRole(org, memberId, dto);
  }

  @Delete(':memberId')
  @HttpCode(204)
  async remove(
    @CurrentOrg() org: OrgContext,
    @Param('memberId', memberIdPipe) memberId: string,
  ): Promise<void> {
    await this.members.remove(org, memberId);
  }
}
