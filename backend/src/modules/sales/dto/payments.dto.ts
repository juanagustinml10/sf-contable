import { Transform, Type } from 'class-transformer';
import { IsDateString, IsIn, IsOptional, IsString, IsUUID, Matches, MaxLength, ValidateNested } from 'class-validator';
import { SalePaymentInputDto } from './create-sale.dto';

function trimOrNull(v: unknown) {
  if (v === null || v === undefined) return null;
  if (typeof v !== 'string') return v;
  const t = v.trim();
  return t === '' ? null : t;
}

export class RegisterPaymentDto extends SalePaymentInputDto {
  @IsOptional()
  @IsUUID('4', { message: 'Cuota inválida.' })
  installmentId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  idempotencyKey?: string;
}

export class VoidPaymentDto {
  @IsOptional()
  @Transform(({ value }) => trimOrNull(value))
  @IsString()
  @MaxLength(500)
  reason?: string | null;
}

export class ConfirmCollectionDto {
  @IsUUID('4')
  accountId!: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  idempotencyKey?: string;

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'La fecha debe tener formato AAAA-MM-DD.' })
  @IsDateString({ strict: true }, { message: 'La fecha debe ser válida.' })
  collectedAt?: string;
}
