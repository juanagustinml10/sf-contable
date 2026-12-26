import { Type } from 'class-transformer';
import { IsDateString, IsEnum, IsIn, IsInt, IsNotEmpty, IsOptional, IsString, IsUUID, Matches, MaxLength, Min, Max, ValidateNested } from 'class-validator';
import { Currency } from '@prisma/client';

const DECIMAL_2 = /^\d{1,12}(\.\d{1,2})?$/;
const DECIMAL_6 = /^\d{1,12}(\.\d{1,6})?$/;

export class ExchangeCheckDto {
  /** Which side of the operation is settled with a check. */
  @IsIn(['RECEIVED', 'ISSUED'])
  side!: 'RECEIVED' | 'ISSUED';

  @IsString() @IsNotEmpty() @MaxLength(60)
  number!: string;

  @IsOptional() @IsString() @MaxLength(80) bankName?: string;
  @IsOptional() @IsString() @MaxLength(120) issuerName?: string;
  @IsOptional() @IsString() @MaxLength(120) beneficiaryName?: string;
  @IsOptional() @IsDateString() issueDate?: string;
  @IsDateString() dueDate!: string;
  @IsOptional() @IsUUID() checkWalletAccountId?: string;
  @IsOptional() @IsString() @MaxLength(4500000) photoData?: string;
}

export class CreateExchangeDto {
  @IsOptional() @IsString() @Matches(/^[A-Za-z0-9:_-]{8,120}$/)
  idempotencyKey?: string;

  @IsDateString()
  occurredAt!: string;

  @IsIn(['THIRD_PARTY', 'OWN_TRANSFER'])
  kind!: 'THIRD_PARTY' | 'OWN_TRANSFER';

  /** What the agency delivers (EXPENSE). */
  @IsUUID() fromAccountId!: string;
  @Matches(DECIMAL_2, { message: 'El importe entregado debe tener hasta 2 decimales.' })
  fromAmount!: string;

  /** What the agency receives (INCOME). */
  @IsUUID() toAccountId!: string;
  @Matches(DECIMAL_2, { message: 'El importe recibido debe tener hasta 2 decimales.' })
  toAmount!: string;

  /** Optional manual reference rate (ARS por USD) used only to explain profitability; never a market feed. */
  @IsOptional() @Matches(DECIMAL_6, { message: 'La cotización de referencia debe tener hasta 6 decimales.' })
  referenceRate?: string;

  /** Explicit, separately posted commission. */
  @IsOptional() @Matches(DECIMAL_2, { message: 'La comisión debe tener hasta 2 decimales.' })
  feeAmount?: string;
  @IsOptional() @IsEnum(Currency) feeCurrency?: Currency;
  @IsOptional() @IsUUID() feeAccountId?: string;

  @IsOptional() @IsString() @MaxLength(120) counterpartyName?: string;
  @IsOptional() @IsString() @MaxLength(120) reference?: string;
  @IsOptional() @IsString() @MaxLength(500) notes?: string;
  @IsOptional() @IsString() @MaxLength(4500000) proofData?: string;

  @IsOptional() @ValidateNested() @Type(() => ExchangeCheckDto)
  check?: ExchangeCheckDto;
}

export class PreviewExchangeDto extends CreateExchangeDto {}

export class VoidExchangeDto {
  @IsString() @Matches(/\S/) @MaxLength(300)
  reason!: string;

  @IsOptional() @IsString() @Matches(/^[A-Za-z0-9:_-]{8,120}$/)
  idempotencyKey?: string;
}

export class ListExchangesQueryDto {
  @IsOptional() @IsString() @MaxLength(120) q?: string;
  @IsOptional() @IsIn(['THIRD_PARTY', 'OWN_TRANSFER']) kind?: string;
  @IsOptional() @IsEnum(Currency) currency?: Currency;
  @IsOptional() @IsIn(['CONFIRMED', 'VOIDED']) status?: string;
  @IsOptional() @IsIn(['PENDING', 'PARTIAL', 'COMPLETED', 'CANCELED', 'VOIDED']) settlementStatus?: string;
  @IsOptional() @IsDateString() dateFrom?: string;
  @IsOptional() @IsDateString() dateTo?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit?: number;
}
