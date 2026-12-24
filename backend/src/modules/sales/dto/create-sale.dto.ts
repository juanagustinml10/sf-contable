import { Transform, Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

function trim(v: unknown) {
  if (typeof v !== 'string') return v;
  const t = v.trim();
  return t === '' ? undefined : t;
}
function trimOrNull(v: unknown) {
  if (v === null || v === undefined) return null;
  if (typeof v !== 'string') return v;
  const t = v.trim();
  return t === '' ? null : t;
}
function money(v: unknown) {
  if (v === null || v === undefined) return v;
  if (typeof v === 'number') return String(v);
  if (typeof v === 'string') return v.trim();
  return v;
}

export class SaleInstallmentInputDto {
  @IsInt()
  @Min(1)
  @Max(360)
  number!: number;

  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'La fecha de vencimiento debe tener formato AAAA-MM-DD.' })
  @IsDateString({ strict: true }, { message: 'La fecha de vencimiento debe ser válida.' })
  dueDate!: string;

  @Transform(({ value }) => money(value))
  @Matches(/^(?!0+(\.0{1,2})?$)\d{1,12}(\.\d{1,2})?$/, { message: 'El importe de la cuota debe ser mayor que cero.' })
  amount!: string;
}

export class SalePaymentInputDto {
  @IsOptional()
  @IsUUID('4')
  accountId?: string;

  @IsIn(['CASH', 'BANK_TRANSFER', 'CHECK'], { message: 'Medio de pago no válido para esta operación.' })
  method!: 'CASH' | 'BANK_TRANSFER' | 'CHECK';

  @IsIn(['ARS', 'USD'])
  currency!: 'ARS' | 'USD';

  @Transform(({ value }) => money(value))
  @Matches(/^(?!0+(\.0{1,2})?$)\d{1,12}(\.\d{1,2})?$/, { message: 'El importe abonado debe ser mayor que cero.' })
  amount!: string;

  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'La fecha de pago debe tener formato AAAA-MM-DD.' })
  @IsDateString({ strict: true }, { message: 'La fecha de pago debe ser válida.' })
  paidAt!: string;

  @IsOptional()
  @Transform(({ value }) => trimOrNull(value))
  @MaxLength(120)
  reference?: string | null;

  @IsOptional()
  @Transform(({ value }) => trimOrNull(value))
  @MaxLength(500)
  notes?: string | null;

  // Transfer proof (base64 data URL) or generic proof
  @IsOptional()
  @IsString()
  @MaxLength(4_500_000)
  proofData?: string;

  // Check fields
  @IsOptional()
  @Transform(({ value }) => trimOrNull(value))
  @MaxLength(60)
  checkNumber?: string | null;

  @IsOptional()
  @Transform(({ value }) => trimOrNull(value))
  @MaxLength(100)
  checkBank?: string | null;

  @IsOptional()
  @Transform(({ value }) => trimOrNull(value))
  @MaxLength(120)
  checkIssuer?: string | null;

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'La fecha de emisión del cheque debe tener formato AAAA-MM-DD.' })
  @IsDateString({ strict: true }, { message: 'La fecha de emisión del cheque debe ser válida.' })
  checkIssueDate?: string;

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'La fecha de vencimiento del cheque debe tener formato AAAA-MM-DD.' })
  @IsDateString({ strict: true }, { message: 'La fecha de vencimiento del cheque debe ser válida.' })
  checkDueDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(4_500_000)
  checkPhotoData?: string;
}

export class CreateSaleDto {
  @IsUUID('4', { message: 'Seleccioná un cliente válido.' })
  clientId!: string;

  @IsUUID('4', { message: 'Seleccioná una moto válida.' })
  motorcycleId!: string;

  @IsIn(['ARS', 'USD'])
  currency!: 'ARS' | 'USD';

  @Transform(({ value }) => money(value))
  @Matches(/^(?!0+(\.0{1,2})?$)\d{1,12}(\.\d{1,2})?$/, { message: 'El precio final debe ser mayor que cero.' })
  finalPrice!: string;

  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'La fecha de venta debe tener formato AAAA-MM-DD.' })
  @IsDateString({ strict: true }, { message: 'La fecha de venta debe ser válida.' })
  saleDate!: string;

  @IsIn(['CASH', 'FINANCED'])
  type!: 'CASH' | 'FINANCED';

  @IsOptional()
  @Transform(({ value }) => trimOrNull(value))
  @MaxLength(1000)
  notes?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  idempotencyKey?: string;

  // CASH
  @IsOptional()
  @ValidateNested()
  @Type(() => SalePaymentInputDto)
  cashPayment?: SalePaymentInputDto;

  // FINANCED
  @IsOptional()
  @Transform(({ value }) => money(value))
  @Matches(/^\d{1,12}(\.\d{1,2})?$/, { message: 'El anticipo debe ser un importe válido.' })
  downPayment?: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => SalePaymentInputDto)
  downPaymentPayment?: SalePaymentInputDto;

  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => SaleInstallmentInputDto)
  installments?: SaleInstallmentInputDto[];
}
