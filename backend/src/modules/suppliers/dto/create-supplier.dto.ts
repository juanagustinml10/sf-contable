import { Transform } from 'class-transformer';
import { IsEmail, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';

function normalizeCuit({ value }: { value: unknown }) {
  return typeof value === 'string' && value.trim() !== '' ? value.replace(/\D/g, '') : value;
}

export class CreateSupplierDto {
  @IsString()
  @MinLength(2, { message: 'Ingresá el nombre comercial o razón social.' })
  @MaxLength(120)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  name!: string;

  @IsOptional()
  @Transform(normalizeCuit)
  @IsString()
  @Matches(/^\d{11}$/, { message: 'El CUIT debe tener 11 dígitos.' })
  cuit?: string;

  @IsString()
  @MinLength(6, { message: 'Ingresá un número de teléfono válido.' })
  @MaxLength(25)
  @Matches(/^[+\d\s()-]+$/, { message: 'El teléfono solo puede contener números, espacios, +, - y paréntesis.' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  phone!: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  address?: string;

  @IsOptional()
  @IsEmail({}, { message: 'Ingresá un correo electrónico válido.' })
  @MaxLength(254)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  email?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  contactName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  notes?: string;
}
