import { Transform } from 'class-transformer';
import {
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
  MinLength,
  ValidateIf,
} from 'class-validator';

function trimOrNull({ value }: { value: unknown }) {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function normalizePrice({ value }: { value: unknown }) {
  if (value === null || value === undefined || value === '') return value === '' ? null : value;
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : String(value);
  return typeof value === 'string' ? value.trim() : value;
}

function emptyToUndefined({ value }: { value: unknown }) {
  return value === '' ? undefined : value;
}

export class CreateMotorcycleDto {
  @IsString()
  @MinLength(2, { message: 'Ingresá la marca de la moto.' })
  @MaxLength(80)
  @Transform(trimOrNull)
  brand!: string;

  @IsString()
  @MinLength(1, { message: 'Ingresá el modelo de la moto.' })
  @MaxLength(80)
  @Transform(trimOrNull)
  model!: string;

  @IsOptional()
  @Transform(emptyToUndefined)
  @Transform(({ value }) => (value === null ? null : value))
  @IsInt({ message: 'El año debe ser un número entero.' })
  @Min(1900)
  @Max(2100)
  year?: number | null;

  @IsOptional()
  @MaxLength(60)
  @Transform(trimOrNull)
  color?: string | null;

  @IsOptional()
  @MaxLength(40)
  @Transform(trimOrNull)
  displacement?: string | null;

  @IsOptional()
  @MaxLength(60)
  @Transform(trimOrNull)
  chassisNumber?: string | null;

  @IsOptional()
  @MaxLength(60)
  @Transform(trimOrNull)
  engineNumber?: string | null;

  @IsOptional()
  @ValidateIf((_, v) => v !== null && v !== undefined)
  @IsUUID('4', { message: 'Seleccioná un proveedor válido.' })
  supplierId?: string | null;

  @IsOptional()
  @Transform(emptyToUndefined)
  @IsDateString({}, { message: 'La fecha de ingreso debe tener formato válido.' })
  entryDate?: string;

  @IsOptional()
  @Transform(normalizePrice)
  @ValidateIf((_, v) => v !== null && v !== undefined)
  @Matches(/^\d{1,12}(\.\d{1,2})?$/, { message: 'El precio de compra debe ser un importe válido (hasta 2 decimales).' })
  purchasePrice?: string | null;

  @Transform(normalizePrice)
  @IsString({ message: 'El precio de venta de referencia es obligatorio.' })
  @Matches(/^(?!0+(\.0{1,2})?$)\d{1,12}(\.\d{1,2})?$/, { message: 'El precio de venta de referencia debe ser mayor que cero (hasta 2 decimales).' })
  salePrice!: string;

  @IsIn(['ARS', 'USD'], { message: 'La moneda debe ser ARS o USD.' })
  currency!: 'ARS' | 'USD';

  @IsOptional()
  @MaxLength(2000000, { message: 'La fotografía es demasiado grande.' })
  @Matches(/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=\r\n]+$/, {
    message: 'La fotografía debe ser una imagen JPG, PNG o WebP.',
  })
  photoData?: string;

  @IsOptional()
  @MaxLength(1000)
  @Transform(trimOrNull)
  notes?: string | null;
}
