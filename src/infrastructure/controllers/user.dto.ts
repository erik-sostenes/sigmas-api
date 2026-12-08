import { ROLE, type TransferableRoleCode } from '../../business/role-codes';
import {
  IsEmail,
  IsInt,
  IsNotEmpty,
  IsString,
  MaxLength,
  Min,
  Matches,
  IsUUID,
  IsIn,
  IsBoolean,
  IsOptional,
  ValidateIf,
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
export class TransferUserRoleDto {
  @IsIn([ROLE.SUFICIENCIA_PRESUPUESTAL, ROLE.SERVICIOS_ADMINISTRATIVOS])
  roleCode: TransferableRoleCode;

  @IsUUID()
  currentHolderId: string;

  @IsUUID()
  nextHolderId: string;

  @IsOptional()
  @IsBoolean()
  reactivateNextHolder?: boolean;
}
export class SetActivityLeaderDto {
  @ValidateIf((_, value: unknown) => value !== null)
  @IsUUID()
  currentLeaderId: string | null;

  @ValidateIf((_, value: unknown) => value !== null)
  @IsUUID()
  nextLeaderId: string | null;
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