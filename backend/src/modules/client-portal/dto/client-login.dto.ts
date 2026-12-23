import { IsString, Matches } from 'class-validator';

export class ClientLoginDto {
  @IsString()
  @Matches(/^\d{12}$/, { message: 'El código debe tener 12 dígitos numéricos.' })
  code!: string;
}
