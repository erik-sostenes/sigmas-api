import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsDefined,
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

export class ProviderEvaluationReportQueryDto {
  @IsNotEmpty({ message: 'startDate es obligatorio.' })
  @IsString({ message: 'startDate debe ser texto.' })
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'startDate debe tener formato YYYY-MM-DD.',
  })
  startDate: string;

  @IsNotEmpty({ message: 'endDate es obligatorio.' })
  @IsString({ message: 'endDate debe ser texto.' })
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'endDate debe tener formato YYYY-MM-DD.',
  })
  endDate: string;
}

export class ProviderTaxAddressDto {
  @IsNotEmpty({ message: 'tipo_vialidad es obligatorio.' })
  @IsString({ message: 'tipo_vialidad debe ser texto.' })
  @MaxLength(60)
  tipo_vialidad: string;

  @IsNotEmpty({ message: 'calle es obligatorio.' })
  @IsString({ message: 'calle debe ser texto.' })
  @MaxLength(150)
  calle: string;

  @IsNotEmpty({ message: 'numero_exterior es obligatorio.' })
  @IsString({ message: 'numero_exterior debe ser texto.' })
  @MaxLength(40)
  numero_exterior: string;

  @IsNotEmpty({ message: 'numero_interior es obligatorio.' })
  @IsString({ message: 'numero_interior debe ser texto.' })
  @MaxLength(40)
  numero_interior: string;

  @IsNotEmpty({ message: 'tipo_asentamiento es obligatorio.' })
  @IsString({ message: 'tipo_asentamiento debe ser texto.' })
  @MaxLength(60)
  tipo_asentamiento: string;

  @IsNotEmpty({ message: 'colonia es obligatorio.' })
  @IsString({ message: 'colonia debe ser texto.' })
  @MaxLength(120)
  colonia: string;

  @IsNotEmpty({ message: 'clave_localidad es obligatorio.' })
  @IsString({ message: 'clave_localidad debe ser texto.' })
  @MaxLength(20)
  clave_localidad: string;

  @IsNotEmpty({ message: 'localidad es obligatorio.' })
  @IsString({ message: 'localidad debe ser texto.' })
  @MaxLength(120)
  localidad: string;

  @IsNotEmpty({ message: 'clave_municipio es obligatorio.' })
  @IsString({ message: 'clave_municipio debe ser texto.' })
  @MaxLength(20)
  clave_municipio: string;

  @IsNotEmpty({ message: 'municipio es obligatorio.' })
  @IsString({ message: 'municipio debe ser texto.' })
  @MaxLength(120)
  municipio: string;

  @IsNotEmpty({ message: 'clave_entidad_federativa es obligatorio.' })
  @IsString({ message: 'clave_entidad_federativa debe ser texto.' })
  @MaxLength(20)
  clave_entidad_federativa: string;

  @IsNotEmpty({ message: 'entidad_federativa es obligatorio.' })
  @IsString({ message: 'entidad_federativa debe ser texto.' })
  @MaxLength(120)
  entidad_federativa: string;

  @IsNotEmpty({ message: 'codigo_postal es obligatorio.' })
  @IsString({ message: 'codigo_postal debe ser texto.' })
  @Matches(/^[0-9]{1,5}$/, {
    message: 'codigo_postal solo admite números, máximo 5 dígitos.',
  })
  codigo_postal: string;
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

  @IsDefined({ message: 'taxAddress es obligatorio.' })
  @ValidateNested()
  @Type(() => ProviderTaxAddressDto)
  taxAddress: ProviderTaxAddressDto;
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
  taxAddress?: ProviderTaxAddressDto;
}
