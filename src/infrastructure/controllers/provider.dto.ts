import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

export class ProviderQueryDto {
  @IsOptional()
  @Transform(({ value }) => {
    if (value === 'true' || value === true) return true;
    if (value === 'false' || value === false) return false;
    return value;
  })
  @IsBoolean({ message: 'active debe ser true o false.' })
  active?: boolean = true;

  @IsOptional()
  @IsString({ message: 'search debe ser texto.' })
  @MaxLength(100, { message: 'search no puede exceder 100 caracteres.' })
  search?: string;
}

export class ProviderTaxAddressDto {
  @IsOptional()
  @IsString({ message: 'tipo_vialidad debe ser texto.' })
  @MaxLength(60)
  tipo_vialidad?: string | null;

  @IsOptional()
  @IsString({ message: 'calle debe ser texto.' })
  @MaxLength(150)
  calle?: string | null;

  @IsOptional()
  @IsString({ message: 'numero_exterior debe ser texto.' })
  @MaxLength(40)
  numero_exterior?: string | null;

  @IsOptional()
  @IsString({ message: 'numero_interior debe ser texto.' })
  @MaxLength(40)
  numero_interior?: string | null;

  @IsOptional()
  @IsString({ message: 'tipo_asentamiento debe ser texto.' })
  @MaxLength(60)
  tipo_asentamiento?: string | null;

  @IsOptional()
  @IsString({ message: 'colonia debe ser texto.' })
  @MaxLength(120)
  colonia?: string | null;

  @IsOptional()
  @IsString({ message: 'clave_localidad debe ser texto.' })
  @MaxLength(20)
  clave_localidad?: string | null;

  @IsOptional()
  @IsString({ message: 'localidad debe ser texto.' })
  @MaxLength(120)
  localidad?: string | null;

  @IsOptional()
  @IsString({ message: 'clave_municipio debe ser texto.' })
  @MaxLength(20)
  clave_municipio?: string | null;

  @IsOptional()
  @IsString({ message: 'municipio debe ser texto.' })
  @MaxLength(120)
  municipio?: string | null;

  @IsOptional()
  @IsString({ message: 'clave_entidad_federativa debe ser texto.' })
  @MaxLength(20)
  clave_entidad_federativa?: string | null;

  @IsOptional()
  @IsString({ message: 'entidad_federativa debe ser texto.' })
  @MaxLength(120)
  entidad_federativa?: string | null;

  @IsOptional()
  @IsString({ message: 'codigo_postal debe ser texto.' })
  @Matches(/^[0-9]{0,5}$/, {
    message: 'codigo_postal solo admite números, máximo 5 dígitos.',
  })
  codigo_postal?: string | null;
}

export class CreateProviderDto {
  @IsString({ message: 'rfc debe ser texto.' })
  @IsNotEmpty({ message: 'rfc es obligatorio.' })
  @MaxLength(13, { message: 'rfc no puede exceder 13 caracteres.' })
  rfc: string;

  @IsString({ message: 'name debe ser texto.' })
  @IsNotEmpty({ message: 'name es obligatorio.' })
  @MaxLength(255, { message: 'name no puede exceder 255 caracteres.' })
  name: string;

  @IsOptional()
  @IsString({ message: 'phone debe ser texto.' })
  @MaxLength(25, { message: 'phone no puede exceder 25 caracteres.' })
  phone?: string | null;

  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== '')
  @IsEmail({}, { message: 'email debe tener formato válido.' })
  @MaxLength(254, { message: 'email no puede exceder 254 caracteres.' })
  email?: string | null;

  @IsOptional()
  @IsString({ message: 'bank debe ser texto.' })
  @MaxLength(100, { message: 'bank no puede exceder 100 caracteres.' })
  bank?: string | null;

  @IsOptional()
  @IsString({ message: 'clabe debe ser texto.' })
  @MaxLength(25, { message: 'clabe no puede exceder 25 caracteres.' })
  clabe?: string | null;

  @IsOptional()
  @ValidateNested()
  @Type(() => ProviderTaxAddressDto)
  taxAddress?: ProviderTaxAddressDto | null;
}

export class UpdateProviderDto {
  @IsOptional()
  @IsString({ message: 'rfc debe ser texto.' })
  @MaxLength(13, { message: 'rfc no puede exceder 13 caracteres.' })
  rfc?: string;

  @IsOptional()
  @IsString({ message: 'name debe ser texto.' })
  @MaxLength(255, { message: 'name no puede exceder 255 caracteres.' })
  name?: string;

  @IsOptional()
  @IsBoolean({ message: 'isActive debe ser booleano.' })
  isActive?: boolean;

  @IsOptional()
  @IsString({ message: 'phone debe ser texto.' })
  @MaxLength(25, { message: 'phone no puede exceder 25 caracteres.' })
  phone?: string | null;

  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== '')
  @IsEmail({}, { message: 'email debe tener formato válido.' })
  @MaxLength(254, { message: 'email no puede exceder 254 caracteres.' })
  email?: string | null;

  @IsOptional()
  @IsString({ message: 'bank debe ser texto.' })
  @MaxLength(100, { message: 'bank no puede exceder 100 caracteres.' })
  bank?: string | null;

  @IsOptional()
  @IsString({ message: 'clabe debe ser texto.' })
  @MaxLength(25, { message: 'clabe no puede exceder 25 caracteres.' })
  clabe?: string | null;

  @IsOptional()
  @ValidateNested()
  @Type(() => ProviderTaxAddressDto)
  taxAddress?: ProviderTaxAddressDto | null;
}
