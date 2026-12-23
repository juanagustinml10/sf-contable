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
  if (value === null || value === undefined) return value;
  if (typeof value === 'string' && !value.trim()) return null;
  if (typeof value === 'number') return String(value);
  return typeof value === 'string' ? value.trim() : value;
}

function emptyToUndefined({ value }: { value: unknown }) {
  return value === '' ? undefined : value;
}

export class UpdateMotorcycleDto {
  @ValidateIf((_, value) => value !== undefined)
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  @Transform(trimOrNull)
  brand?: string;

  @ValidateIf((_, value) => value !== undefined)
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  @Transform(trimOrNull)
  model?: string;

  @IsOptional()
  @Transform(emptyToUndefined)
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
  @IsUUID('4', { message: 'Seleccioná un proveedor válido.' })
  supplierId?: string | null;

  @ValidateIf((_, value) => value !== undefined)
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Usá el formato AAAA-MM-DD para la fecha de ingreso.' })
  @IsDateString({ strict: true }, { message: 'La fecha de ingreso debe ser válida.' })
  entryDate?: string;

  @IsOptional()
  @Transform(normalizePrice)
  @Matches(/^\d{1,12}(\.\d{1,2})?$/, { message: 'El precio de compra debe ser un importe válido (hasta 2 decimales).' })
  purchasePrice?: string | null;

  @ValidateIf((_, value) => value !== undefined)
  @Transform(normalizePrice)
  @Matches(/^(?!0+(\.0{1,2})?$)\d{1,12}(\.\d{1,2})?$/, { message: 'El precio de venta de referencia debe ser mayor que cero (hasta 2 decimales).' })
  salePrice?: string;

  @ValidateIf((_, value) => value !== undefined)
  @IsIn(['ARS', 'USD'], { message: 'La moneda debe ser ARS o USD.' })
  currency?: 'ARS' | 'USD';

  @IsOptional()
  @MaxLength(2796230, { message: 'La fotografía es demasiado grande.' })
  @Matches(/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=\r\n]+$/, {
    message: 'La fotografía debe ser una imagen JPG, PNG o WebP.',
  })
  photoData?: string | null;

  @IsOptional()
  @MaxLength(1000)
  @Transform(trimOrNull)
  notes?: string | null;
}
