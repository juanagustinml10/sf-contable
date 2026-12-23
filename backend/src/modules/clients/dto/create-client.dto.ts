import { Transform } from 'class-transformer';
import { IsEmail, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';

function normalizeDni({ value }: { value: unknown }) {
  return typeof value === 'string' ? value.replace(/\D/g, '') : value;
}

export class CreateClientDto {
  @IsString()
  @MinLength(2, { message: 'El nombre debe tener al menos 2 caracteres.' })
  @MaxLength(80)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  firstName!: string;

  @IsString()
  @MinLength(2, { message: 'El apellido debe tener al menos 2 caracteres.' })
  @MaxLength(80)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  lastName!: string;

  @Transform(normalizeDni)
  @IsString()
  @Matches(/^\d{7,10}$/, { message: 'El DNI debe contener entre 7 y 10 dígitos.' })
  documentNumber!: string;

  @IsString()
  @MinLength(6, { message: 'Ingresá un número de teléfono válido.' })
  @MaxLength(25)
  @Matches(/^[+\d\s()-]+$/, { message: 'El teléfono solo puede contener números, espacios, +, - y paréntesis.' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  phone!: string;

  @IsString()
  @MinLength(3, { message: 'Ingresá la dirección del cliente.' })
  @MaxLength(200)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  address!: string;

  @IsOptional()
  @IsEmail({}, { message: 'Ingresá un correo electrónico válido.' })
  @MaxLength(254)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  email?: string;
}
