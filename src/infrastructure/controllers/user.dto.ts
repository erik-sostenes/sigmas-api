import {
  IsEmail,
  IsInt,
  IsNotEmpty,
  IsString,
  MaxLength,
  Min,
  Matches,
} from 'class-validator';

export class CreateUserDto {
  @IsEmail({}, { message: 'El correo electrónico no es válido' })
  @IsNotEmpty()
  email: string;

  @IsInt()
  @Min(1)
  departmentId: number;

  @IsString()
  @IsNotEmpty()
  @MaxLength(30)
  title: string;
}
export class UpdateUserProfileDto {
  @IsString()
  @Matches(/\S/, { message: 'El nombre es obligatorio' })
  @MaxLength(80)
  firstName: string;

  @IsString()
  @Matches(/\S/, { message: 'Los apellidos son obligatorios' })
  @MaxLength(80)
  lastName: string;

  @IsString()
  @Matches(/\S/, { message: 'El puesto es obligatorio' })
  @MaxLength(30)
  title: string;

  @IsInt()
  @Min(1)
  departmentId: number;
}