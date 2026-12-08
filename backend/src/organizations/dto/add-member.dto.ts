import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEmail, IsIn, MaxLength } from 'class-validator';
import { SYSTEM_ROLES, type SystemRoleKey } from '../../rbac/rbac.constants';

const ROLE_KEYS = Object.values(SYSTEM_ROLES);

export class AddMemberDto {
  @ApiProperty({ example: 'staff@example.com' })
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @ApiProperty({ enum: ROLE_KEYS, example: SYSTEM_ROLES.WAREHOUSE_STAFF })
  @IsIn(ROLE_KEYS)
  roleKey!: SystemRoleKey;
}
