import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsDateString,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { AccountType, Currency, MovementDirection, MovementType } from '@prisma/client';

const DECIMAL_RE = /^\d{1,12}(\.\d{1,2})?$/;

export class IdempotentDto {
  @IsOptional() @IsString() @Matches(/^[A-Za-z0-9:_-]{8,120}$/)
  idempotencyKey?: string;
}

export class CreateAccountDto extends IdempotentDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  name!: string;

  @IsIn(['CASH', 'BANK', 'CHECK_WALLET'])
  type!: AccountType;

  @IsEnum(Currency)
  currency!: Currency;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  bankName?: string;

  @Matches(DECIMAL_RE, { message: 'El saldo inicial debe tener hasta 2 decimales.' })
  openingBalance!: string;

  @IsDateString()
  openingDate!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}

export class UpdateAccountDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  bankName?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}

export class CreateCategoryDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  name!: string;

  @IsEnum(MovementDirection)
  kind!: MovementDirection;
}

export class UpdateCategoryDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  name?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class CreateManualMovementDto {
  @IsOptional() @IsString() @MaxLength(4500000) proofData?: string;
  @IsIn(['INCOME', 'EXPENSE'])
  direction!: 'INCOME' | 'EXPENSE';

  @IsUUID()
  accountId!: string;

  @IsOptional()
  @IsUUID()
  categoryId?: string;

  @Matches(DECIMAL_RE, { message: 'El importe debe tener hasta 2 decimales.' })
  amount!: string;

  @IsEnum(Currency)
  currency!: Currency;

  @IsDateString()
  occurredAt!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  concept!: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  paymentMethod?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  reference?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  idempotencyKey?: string;
}

export class VoidMovementDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(300)
  reason!: string;
}

export class CreateTransferDto {
  @IsUUID()
  fromAccountId!: string;

  @IsUUID()
  toAccountId!: string;

  @Matches(DECIMAL_RE, { message: 'El importe debe tener hasta 2 decimales.' })
  amount!: string;

  @IsEnum(Currency)
  currency!: Currency;

  @IsDateString()
  occurredAt!: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  reference?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  idempotencyKey?: string;
}

export class CreatePayableDto extends IdempotentDto {
  @IsOptional() @IsString() @Matches(/^[+\d ()-]{6,30}$/) creditorPhone?: string;
  @IsOptional()
  @IsUUID()
  supplierId?: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  creditorName!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  description!: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  category?: string;

  @Matches(DECIMAL_RE, { message: 'El importe debe tener hasta 2 decimales.' })
  totalAmount!: string;

  @IsEnum(Currency)
  currency!: Currency;

  @IsDateString()
  issueDate!: string;

  @IsOptional()
  @IsDateString()
  dueDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  reference?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}

export class UpdatePayableDto {
  @IsOptional() @IsString() @Matches(/^[+\d ()-]{6,30}$/) creditorPhone?: string;
  @IsOptional() @IsString() @MaxLength(120) creditorName?: string;
  @IsOptional() @IsString() @MaxLength(200) description?: string;
  @IsOptional() @IsString() @MaxLength(60) category?: string;
  @IsOptional() @IsDateString() dueDate?: string;
  @IsOptional() @IsString() @MaxLength(120) reference?: string;
  @IsOptional() @IsString() @MaxLength(500) notes?: string;
}

export class PayPayableDto {
  @IsUUID()
  accountId!: string;

  @Matches(DECIMAL_RE, { message: 'El importe debe tener hasta 2 decimales.' })
  amount!: string;

  @IsDateString()
  paidAt!: string;

  @IsOptional() @IsString() @MaxLength(120) reference?: string;
  @IsOptional() @IsString() @MaxLength(500) notes?: string;
  @IsOptional() @IsString() @MaxLength(120) idempotencyKey?: string;
}

export class CreateCheckDto extends IdempotentDto {
  @IsOptional() @IsUUID() payableId?: string;
  @IsIn(['RECEIVED', 'ISSUED'])
  type!: 'RECEIVED' | 'ISSUED';

  @IsString() @IsNotEmpty() @MaxLength(60)
  number!: string;

  @IsOptional() @IsString() @MaxLength(80) bankName?: string;
  @IsOptional() @IsString() @MaxLength(120) issuerName?: string;
  @IsOptional() @IsString() @MaxLength(120) beneficiaryName?: string;

  @Matches(DECIMAL_RE) amount!: string;
  @IsEnum(Currency) currency!: Currency;
  @IsOptional() @IsDateString() issueDate?: string;
  @IsDateString() dueDate!: string;

  @IsOptional() @IsUUID() accountId?: string; // cartera for received / issuing bank for issued
  @IsOptional() @IsString() @MaxLength(120) reference?: string;
  @IsOptional() @IsString() @MaxLength(500) notes?: string;
  @IsOptional() @IsString() @MaxLength(4500000) photoData?: string;
}

export class CheckStatusDto {
  @IsIn(['PENDING', 'DEPOSITED', 'CLEARED', 'REJECTED', 'CANCELED', 'DELIVERED'])
  status!: 'PENDING' | 'DEPOSITED' | 'CLEARED' | 'REJECTED' | 'CANCELED' | 'DELIVERED';

  @IsOptional() @IsUUID() settlementAccountId?: string; // bank account when clearing received check
  @IsOptional() @IsDateString() occurredAt?: string;
  @IsOptional() @IsString() @MaxLength(300) reason?: string;
  @IsOptional() @IsString() @MaxLength(120) idempotencyKey?: string;
}

export class CreateCashAuditDto extends IdempotentDto {
  @IsUUID()
  accountId!: string;

  @Matches(DECIMAL_RE)
  countedBalance!: string;

  @IsDateString()
  auditedAt!: string;

  @IsOptional() @IsDateString() periodFrom?: string;
  @IsOptional() @IsDateString() periodTo?: string;
  @IsOptional() @IsString() @MaxLength(500) notes?: string;
}

export class ListMovementsQueryDto {
  @IsOptional() @IsString() q?: string;
  @IsOptional() @IsEnum(MovementType) type?: MovementType;
  @IsOptional() @IsIn(['INCOME', 'EXPENSE']) direction?: 'INCOME' | 'EXPENSE';
  @IsOptional() @IsUUID() accountId?: string;
  @IsOptional() @IsUUID() payableId?: string;
  @IsOptional() @IsUUID() categoryId?: string;
  @IsOptional() @IsEnum(Currency) currency?: Currency;
  @IsOptional() @IsDateString() dateFrom?: string;
  @IsOptional() @IsDateString() dateTo?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) limit?: number;
}

export class ListPayablesQueryDto {
  @IsOptional() @IsString() q?: string;
  @IsOptional() @IsIn(['ALL', 'PENDING', 'PARTIALLY_PAID', 'PAID', 'OVERDUE', 'CANCELED']) status?: string;
  @IsOptional() @IsEnum(Currency) currency?: Currency;
  @IsOptional() @IsDateString() dueBefore?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) limit?: number;
}

export class OpenCashAuditDto extends IdempotentDto {
  @IsUUID() accountId!: string;
  @IsOptional() @IsString() @MaxLength(500) notes?: string;
}

export class CloseCashAuditDto extends IdempotentDto {
  @Matches(DECIMAL_RE) countedBalance!: string;
  @IsOptional() @IsString() @MaxLength(500) notes?: string;
}

export class FinancialOpeningDto extends IdempotentDto {
  @IsDateString() openingDate!: string;
  @IsString() @Matches(/\S/) @MaxLength(2000) reconciliationNotes!: string;
}
