import { Transform } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';

export class ListSalesQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  q?: string;

  @IsOptional()
  @IsIn(['CASH', 'FINANCED'])
  type?: 'CASH' | 'FINANCED';

  @IsOptional()
  @IsIn(['CONFIRMED', 'CANCELLED', 'DRAFT', 'ALL'])
  status?: 'CONFIRMED' | 'CANCELLED' | 'DRAFT' | 'ALL';

  @IsOptional()
  @IsUUID('4')
  clientId?: string;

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
