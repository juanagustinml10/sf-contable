import { Transform } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';

export class ListMotorcyclesQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  q?: string;

  @IsOptional()
  @IsIn(['ACTIVE', 'AVAILABLE', 'RESERVED', 'SOLD', 'INACTIVE', 'ALL'])
  status?: 'ACTIVE' | 'AVAILABLE' | 'RESERVED' | 'SOLD' | 'INACTIVE' | 'ALL' = 'ACTIVE';

  @IsOptional()
  @IsUUID('4')
  supplierId?: string;

  @IsOptional()
  @Transform(({ value }) => (value === '' || value === undefined ? 1 : Number(value)))
  @IsInt()
  @Min(1)
  page?: number = 1;

  @IsOptional()
  @Transform(({ value }) => (value === '' || value === undefined ? 10 : Number(value)))
  @IsInt()
  @Min(1)
  @Max(50)
  limit?: number = 10;
}
