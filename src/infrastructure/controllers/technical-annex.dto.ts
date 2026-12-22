import {
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import {
  EDUCATIONAL_PROGRAM_MAX_LENGTH,
  PROJECT_CODE_MAX_LENGTH,
  PROJECT_NAME_MAX_LENGTH,
  RESOURCE_SCHEDULE_MONTH_REGEX,
} from '../../business/technical-annex.model';
import {
  formatMoney,
  MAX_MONEY_AMOUNT,
  MIN_POSITIVE_AMOUNT,
  MONEY_DECIMALS,
} from '../../business/money';
import { ISO_DATE_PATTERN } from '../../business/report-period';
import {
  REQUEST_STATUSES,
  type RequestStatus,
} from '../../business/purchase-request.model';
import {
  STATUS_GROUPS,
  type StatusGroup,
} from '../../business/purchase-request.ports';

export class ListTechnicalAnnexesQueryDto {
  @IsOptional()
  @IsIn(REQUEST_STATUSES, { message: 'status no es un estatus válido.' })
  status?: RequestStatus;

  @IsOptional()
  @IsIn(STATUS_GROUPS, {
    message:
      'statusGroup debe ser uno de: por_validar, en_proceso, aprobadas, rechazadas.',
  })
  statusGroup?: StatusGroup;

  @IsOptional()
  @IsString({ message: 'search debe ser texto.' })
  @MaxLength(20, { message: 'search no puede exceder 20 caracteres.' })
  search?: string;

  @IsOptional()
  @IsString({ message: 'startDate debe ser texto.' })
  @Matches(ISO_DATE_PATTERN, {
    message: 'startDate debe tener formato YYYY-MM-DD.',
  })
  startDate?: string;

  @IsOptional()
  @IsString({ message: 'endDate debe ser texto.' })
  @Matches(ISO_DATE_PATTERN, {
    message: 'endDate debe tener formato YYYY-MM-DD.',
  })
  endDate?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'page debe ser un número entero.' })
  @Min(1, { message: 'page debe ser al menos 1.' })
  page?: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'limit debe ser un número entero.' })
  @Min(1, { message: 'limit debe ser al menos 1.' })
  @Max(100, { message: 'limit no puede ser mayor a 100.' })
  limit?: number = 10;
}

export class TechnicalAnnexItemAssignmentDto {
  @IsUUID('all', { message: 'productItemId debe ser un UUID válido.' })
  productItemId: string;

  @IsUUID('all', { message: 'requestComponentId debe ser un UUID válido.' })
  requestComponentId: string;

  @IsOptional()
  @IsNumber(
    { maxDecimalPlaces: MONEY_DECIMALS },
    { message: `amount debe tener máximo ${MONEY_DECIMALS} decimales.` },
  )
  @Min(MIN_POSITIVE_AMOUNT, {
    message: 'amount debe ser mayor a 0.',
  })
  @Max(MAX_MONEY_AMOUNT, {
    message: `amount no puede ser mayor a ${formatMoney(MAX_MONEY_AMOUNT)}.`,
  })
  amount?: number;
}

// Subtotal obligatorio; los demás campos y la asignación de partidas son opcionales.
export class UpdateTechnicalAnnexDto {
  @IsOptional()
  @ValidateIf(
    (o: UpdateTechnicalAnnexDto) =>
      o.educationalProgram !== undefined && o.educationalProgram !== null,
  )
  @IsString({ message: 'educationalProgram debe ser texto.' })
  @MaxLength(EDUCATIONAL_PROGRAM_MAX_LENGTH, {
    message: `educationalProgram no puede exceder ${EDUCATIONAL_PROGRAM_MAX_LENGTH} caracteres.`,
  })
  educationalProgram?: string | null;

  @IsOptional()
  @ValidateIf(
    (o: UpdateTechnicalAnnexDto) =>
      o.projectCode !== undefined && o.projectCode !== null,
  )
  @IsString({ message: 'projectCode debe ser texto.' })
  @MaxLength(PROJECT_CODE_MAX_LENGTH, {
    message: `projectCode no puede exceder ${PROJECT_CODE_MAX_LENGTH} caracteres.`,
  })
  projectCode?: string | null;

  @IsOptional()
  @ValidateIf(
    (o: UpdateTechnicalAnnexDto) =>
      o.projectName !== undefined && o.projectName !== null,
  )
  @IsString({ message: 'projectName debe ser texto.' })
  @MaxLength(PROJECT_NAME_MAX_LENGTH, {
    message: `projectName no puede exceder ${PROJECT_NAME_MAX_LENGTH} caracteres.`,
  })
  projectName?: string | null;

  @IsOptional()
  @ValidateIf(
    (o: UpdateTechnicalAnnexDto) =>
      o.resourceScheduleMonth !== undefined &&
      o.resourceScheduleMonth !== null &&
      o.resourceScheduleMonth !== '',
  )
  @IsString({ message: 'resourceScheduleMonth debe ser texto.' })
  @Matches(RESOURCE_SCHEDULE_MONTH_REGEX, {
    message:
      'resourceScheduleMonth debe tener formato YYYY-MM (por ejemplo, 2026-08).',
  })
  resourceScheduleMonth?: string | null;

  @Type(() => Number)
  @IsNumber(
    { maxDecimalPlaces: MONEY_DECIMALS },
    { message: `subtotal debe tener máximo ${MONEY_DECIMALS} decimales.` },
  )
  @Min(MIN_POSITIVE_AMOUNT, { message: 'subtotal debe ser mayor a 0.' })
  @Max(MAX_MONEY_AMOUNT, {
    message: `subtotal no puede ser mayor a ${formatMoney(MAX_MONEY_AMOUNT)}.`,
  })
  subtotal: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber(
    { maxDecimalPlaces: MONEY_DECIMALS },
    { message: `iva debe tener máximo ${MONEY_DECIMALS} decimales.` },
  )
  @Min(0, { message: 'iva debe ser mayor o igual a 0.' })
  @Max(MAX_MONEY_AMOUNT, {
    message: `iva no puede ser mayor a ${formatMoney(MAX_MONEY_AMOUNT)}.`,
  })
  iva?: number;

  @IsOptional()
  @IsArray({ message: 'itemAssignments debe ser un arreglo.' })
  @ArrayMinSize(1, {
    message: 'itemAssignments debe incluir al menos una asignación.',
  })
  @ValidateNested({ each: true })
  @Type(() => TechnicalAnnexItemAssignmentDto)
  itemAssignments?: TechnicalAnnexItemAssignmentDto[];
}

export class CreateTechnicalAnnexDto extends UpdateTechnicalAnnexDto {
  @IsUUID('all', { message: 'purchaseRequestId debe ser un UUID válido.' })
  purchaseRequestId: string;
}

export class ConsolidatedTechnicalAnnexDto {
  @IsArray({ message: 'ids debe ser un arreglo.' })
  @ArrayMinSize(1, {
    message: 'Debes seleccionar al menos un anexo técnico.',
  })
  @IsUUID('all', { each: true, message: 'Cada id debe ser un UUID válido.' })
  ids: string[];
}
