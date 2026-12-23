import { Transform } from 'class-transformer';
import { IsEmail, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';

function normalizeDni({ value }: { value: unknown }) {
  return typeof value === 'string' ? value.replace(/\D/g, '') : value;
}

export class UpdateClientDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  firstName?: string;

  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  lastName?: string;

  @IsOptional()
  @Transform(normalizeDni)
  @IsString()
  @Matches(/^\d{7,10}$/, { message: 'El DNI debe contener entre 7 y 10 dígitos.' })
  documentNumber?: string;

  @IsOptional()
  @IsString()
  @MinLength(6)
  @MaxLength(25)
  @Matches(/^[+\d\s()-]+$/)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  phone?: string;

  @IsOptional()
  @IsString()
  @MinLength(3)
  @MaxLength(200)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  address?: string;

  @IsOptional()
  @IsEmail({}, { message: 'Ingresá un correo electrónico válido.' })
  @MaxLength(254)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  email?: string;
}
