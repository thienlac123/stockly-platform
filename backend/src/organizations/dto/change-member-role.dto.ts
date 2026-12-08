import { ApiProperty } from '@nestjs/swagger';
import { IsIn } from 'class-validator';
import { SYSTEM_ROLES, type SystemRoleKey } from '../../rbac/rbac.constants';

const ROLE_KEYS = Object.values(SYSTEM_ROLES);

export class ChangeMemberRoleDto {
  @ApiProperty({ enum: ROLE_KEYS, example: SYSTEM_ROLES.WAREHOUSE_MANAGER })
  @IsIn(ROLE_KEYS)
  roleKey!: SystemRoleKey;
}
