import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsString, MaxLength, MinLength } from 'class-validator';
import { normalizeName } from '../normalize';

export class CategoryDto {
  @ApiProperty({ example: 'Fashion' })
  @Transform(({ value }) =>
    typeof value === 'string' ? normalizeName(value) : value,
  )
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  name!: string;
}
