import { IsEmail, IsString, MaxLength, MinLength, IsUUID } from 'class-validator';

export class CreateUserDto {
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  name!: string;

  @IsEmail({}, { message: 'Correo electrónico inválido.' })
  @MaxLength(254)
  email!: string;

  @IsString()
  @MinLength(8, { message: 'La contraseña debe tener al menos 8 caracteres.' })
  @MaxLength(200)
  password!: string;

  @IsUUID()
  roleId!: string;
}
