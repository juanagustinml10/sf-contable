import { IsDateString, IsIn, IsOptional, IsString, IsUUID, Matches, MaxLength, MinLength } from 'class-validator';

export class ReconcileDto {
  @IsIn(['PAYMENT', 'CHECK', 'PURCHASE']) sourceType!: 'PAYMENT' | 'CHECK' | 'PURCHASE';
  @IsUUID('4') sourceId!: string;
  @IsIn(['LINKED', 'POSTED', 'OPENING']) resolution!: 'LINKED' | 'POSTED' | 'OPENING';
  @IsUUID('4') accountId!: string;
  @IsOptional() @IsUUID('4') movementId?: string;
  @IsOptional() @IsDateString({ strict: true }) occurredAt?: string;
  @IsString() @MinLength(5) @MaxLength(1000) reason!: string;
  @IsString() @MinLength(8) @MaxLength(120) idempotencyKey!: string;
}

export class MotorcycleCostDto {
  @IsUUID('4') motorcycleId!: string;
  @IsString() @MinLength(3) @MaxLength(300) description!: string;
  @Matches(/^(?!0+(\.0{1,2})?$)\d{1,12}(\.\d{1,2})?$/) amount!: string;
  @IsIn(['ARS', 'USD']) currency!: 'ARS' | 'USD';
  @IsDateString({ strict: true }) occurredAt!: string;
  @IsOptional() @IsUUID('4') movementId?: string;
  @IsOptional() @IsUUID('4') accountId?: string;
  @IsOptional() @IsIn(['CASH', 'BANK_TRANSFER']) paymentMethod?: string;
  @IsString() @MinLength(8) @MaxLength(120) idempotencyKey!: string;
}
