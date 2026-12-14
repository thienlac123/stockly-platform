import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { normalizeName } from '../normalize';

const normalize = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? normalizeName(value) : value;

export class CreateUnitDto {
  @ApiProperty({ example: 'Kilogram' })
  @Transform(normalize)
  @IsString()
  @MinLength(1)
  @MaxLength(50)
  name!: string;

  @ApiProperty({ example: 'kg' })
  @Transform(normalize)
  @IsString()
  @MinLength(1)
  @MaxLength(10)
  abbreviation!: string;
}

export class UpdateUnitDto {
  @ApiPropertyOptional({ example: 'Kilogram' })
  @IsOptional()
  @Transform(normalize)
  @IsString()
  @MinLength(1)
  @MaxLength(50)
  name?: string;

  @ApiPropertyOptional({ example: 'kg' })
  @IsOptional()
  @Transform(normalize)
  @IsString()
  @MinLength(1)
  @MaxLength(10)
  abbreviation?: string;
}
