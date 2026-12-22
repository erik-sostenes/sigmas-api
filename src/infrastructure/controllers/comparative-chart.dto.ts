import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsIn,
  IsInt,
  IsNotEmpty,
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
  formatMoney,
  MAX_MONEY_AMOUNT,
  MAX_UNIT_PRICE,
  MONEY_DECIMALS,
} from '../../business/money';
import { ISO_DATE_PATTERN } from '../../business/report-period';
import {
  CHART_MAX_PROVIDERS,
  CHART_MIN_PROVIDERS,
  EVALUATION_CRITERIA,
  type EvaluationCriterion,
} from '../../business/comparative-chart.model';
import {
  REQUEST_STATUSES,
  type RequestStatus,
} from '../../business/purchase-request.model';
import {
  STATUS_GROUPS,
  type StatusGroup,
} from '../../business/purchase-request.ports';

export class ListComparativeChartsQueryDto {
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

export class ChartItemDto {
  @IsUUID('all', { message: 'productItemId debe ser un UUID válido.' })
  productItemId: string;

  @ValidateIf((o: ChartItemDto) => o.unitCost !== null)
  @IsNumber(
    { maxDecimalPlaces: MONEY_DECIMALS },
    { message: `unitCost debe tener máximo ${MONEY_DECIMALS} decimales.` },
  )
  @Min(0, { message: 'unitCost debe ser mayor o igual a 0.' })
  @Max(MAX_UNIT_PRICE, {
    message: `unitCost no puede ser mayor a ${formatMoney(MAX_UNIT_PRICE)}.`,
  })
  unitCost: number | null;
}

export class ChartEvaluationDto {
  @IsIn(EVALUATION_CRITERIA, { message: 'criterion no es válido.' })
  criterion: EvaluationCriterion;

  @IsInt({ message: 'score debe ser un número entero.' })
  @Min(0, { message: 'score mínimo es 0.' })
  @Max(9, { message: 'score máximo es 9.' })
  score: number;

  @IsString({ message: 'observation debe ser texto.' })
  @IsNotEmpty({ message: 'observation es obligatoria.' })
  @MaxLength(500, {
    message: 'observation no puede exceder 500 caracteres.',
  })
  observation: string;
}

export class ChartColumnDto {
  @IsInt({ message: 'providerId debe ser un entero positivo.' })
  @Min(1, { message: 'providerId debe ser al menos 1.' })
  providerId: number;

  @IsNumber(
    { maxDecimalPlaces: MONEY_DECIMALS },
    { message: `iva debe tener máximo ${MONEY_DECIMALS} decimales.` },
  )
  @Min(0, { message: 'iva debe ser mayor o igual a 0.' })
  @Max(MAX_MONEY_AMOUNT, {
    message: `iva no puede ser mayor a ${formatMoney(MAX_MONEY_AMOUNT)}.`,
  })
  iva: number;

  @IsOptional()
  @IsNumber(
    { maxDecimalPlaces: MONEY_DECIMALS },
    { message: `retentionIva debe tener máximo ${MONEY_DECIMALS} decimales.` },
  )
  @Min(0, { message: 'retentionIva debe ser mayor o igual a 0.' })
  @Max(MAX_MONEY_AMOUNT, {
    message: `retentionIva no puede ser mayor a ${formatMoney(MAX_MONEY_AMOUNT)}.`,
  })
  retentionIva?: number = 0;

  @IsOptional()
  @IsNumber(
    { maxDecimalPlaces: MONEY_DECIMALS },
    { message: `retentionIsr debe tener máximo ${MONEY_DECIMALS} decimales.` },
  )
  @Min(0, { message: 'retentionIsr debe ser mayor o igual a 0.' })
  @Max(MAX_MONEY_AMOUNT, {
    message: `retentionIsr no puede ser mayor a ${formatMoney(MAX_MONEY_AMOUNT)}.`,
  })
  retentionIsr?: number = 0;

  @IsArray({ message: 'items debe ser un arreglo.' })
  @ArrayMinSize(1, { message: 'Debe incluir al menos 1 artículo.' })
  @ValidateNested({ each: true })
  @Type(() => ChartItemDto)
  items: ChartItemDto[];

  @IsArray({ message: 'evaluations debe ser un arreglo.' })
  @ArrayMinSize(5, { message: 'Debe incluir los 5 criterios de evaluación.' })
  @ArrayMaxSize(5, { message: 'Debe incluir exactamente 5 criterios.' })
  @ValidateNested({ each: true })
  @Type(() => ChartEvaluationDto)
  evaluations: ChartEvaluationDto[];
}

export class UpdateComparativeChartDto {
  @IsOptional()
  @Matches(ISO_DATE_PATTERN, {
    message: 'chartDate debe tener formato YYYY-MM-DD.',
  })
  @IsDateString(
    { strict: true },
    { message: 'chartDate debe ser una fecha válida.' },
  )
  chartDate?: string;

  @IsOptional()
  @ValidateIf((o: UpdateComparativeChartDto) => o.awardedJustification !== null)
  @IsString({ message: 'awardedJustification debe ser texto.' })
  @MaxLength(2000, {
    message: 'awardedJustification no puede exceder 2000 caracteres.',
  })
  awardedJustification?: string | null;

  @IsOptional()
  @ValidateIf((o: UpdateComparativeChartDto) => o.deliveryDate !== null)
  @Matches(ISO_DATE_PATTERN, {
    message: 'deliveryDate debe tener formato YYYY-MM-DD.',
  })
  @IsDateString(
    { strict: true },
    { message: 'deliveryDate debe ser una fecha válida.' },
  )
  deliveryDate?: string | null;

  @IsArray({ message: 'columns debe ser un arreglo.' })
  @ArrayMinSize(CHART_MIN_PROVIDERS, {
    message: `Debe incluir de ${CHART_MIN_PROVIDERS} a ${CHART_MAX_PROVIDERS} proveedores.`,
  })
  @ArrayMaxSize(CHART_MAX_PROVIDERS, {
    message: `Debe incluir de ${CHART_MIN_PROVIDERS} a ${CHART_MAX_PROVIDERS} proveedores.`,
  })
  @ValidateNested({ each: true })
  @Type(() => ChartColumnDto)
  columns: ChartColumnDto[];
}

export class CreateComparativeChartDto extends UpdateComparativeChartDto {
  @IsUUID('all', { message: 'purchaseRequestId debe ser un UUID válido.' })
  purchaseRequestId: string;
}
