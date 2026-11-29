import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiParam, ApiTags } from '@nestjs/swagger';
import type { OrgContext } from '../auth/authenticated-request';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentOrg } from '../rbac/current-org.decorator';
import { OrgAccessGuard } from '../rbac/org-access.guard';
import { RequirePermissions } from '../rbac/permissions.decorator';
import { PERMISSIONS } from '../rbac/rbac.constants';
import { AddMemberDto } from './dto/add-member.dto';
import { MembersService } from './members.service';

@ApiTags('members')
@ApiBearerAuth()
@ApiParam({ name: 'orgId', description: 'The ID of the organization' })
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
}