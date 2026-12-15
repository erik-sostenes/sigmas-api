import { InvalidProviderFieldError } from './provider.errors';

// Umbral mínimo sobre el puntaje total (0–45) para clasificar como CONFIABLE.
export const RELIABLE_SCORE_THRESHOLD = 6;

const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

const SPANISH_MONTHS = [
  'ENERO',
  'FEBRERO',
  'MARZO',
  'ABRIL',
  'MAYO',
  'JUNIO',
  'JULIO',
  'AGOSTO',
  'SEPTIEMBRE',
  'OCTUBRE',
  'NOVIEMBRE',
  'DICIEMBRE',
] as const;

export type ProviderEvaluationResult = 'CONFIABLE' | 'NO CONFIABLE';

export interface ProviderEvaluationPeriod {
  startDate: string;
  endDate: string;
}

export interface ProviderEvaluationSourceRow {
  providerId: number;
  providerName: string;
  precio: number;
  tiempoEntrega: number;
  tiempoRespuesta: number;
  financiamiento: number;
  garantia: number;
  total: number;
}

export interface ProviderEvaluationReportRow
  extends ProviderEvaluationSourceRow {
  result: ProviderEvaluationResult;
}

export interface ProviderEvaluationReport {
  startDate: string;
  endDate: string;
  periodLabel: string;
  rows: ProviderEvaluationReportRow[];
}

interface DateParts {
  year: number;
  month: number;
  day: number;
  dayText: string;
  monthText: string;
  yearText: string;
}

function parseCalendarDate(raw: string, field: string): string {
  const normalized = raw.trim();
  const match = ISO_DATE_PATTERN.exec(normalized);
  if (!match) {
    throw new InvalidProviderFieldError(
      field,
      'debe ser una fecha válida con formato YYYY-MM-DD',
    );
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const utcDate = new Date(Date.UTC(year, month - 1, day));

  if (
    utcDate.getUTCFullYear() !== year ||
    utcDate.getUTCMonth() + 1 !== month ||
    utcDate.getUTCDate() !== day
  ) {
    throw new InvalidProviderFieldError(
      field,
      'debe ser una fecha válida con formato YYYY-MM-DD',
    );
  }

  return normalized;
}

function toDateParts(isoDate: string): DateParts {
  const [yearText, monthText, dayText] = isoDate.split('-');
  const month = Number(monthText);
  return {
    year: Number(yearText),
    month,
    day: Number(dayText),
    dayText,
    monthText: SPANISH_MONTHS[month - 1],
    yearText,
  };
}

/** Valida el rango de fechas de evaluación y devuelve sus valores normalizados. */
export function validateEvaluationPeriod(
  period: ProviderEvaluationPeriod,
): ProviderEvaluationPeriod {
  const startDate = parseCalendarDate(period.startDate, 'startDate');
  const endDate = parseCalendarDate(period.endDate, 'endDate');

  if (startDate > endDate) {
    throw new InvalidProviderFieldError(
      'startDate',
      'no puede ser posterior a endDate',
    );
  }

  return { startDate, endDate };
}

/** Formatea el periodo de evaluación como en el encabezado del formato oficial. */
export function formatPeriodLabel(startDate: string, endDate: string): string {
  const start = toDateParts(startDate);
  const end = toDateParts(endDate);

  if (start.year === end.year) {
    return `PERIODO DEL ${start.dayText} DE ${start.monthText} AL ${end.dayText} DE ${end.monthText} DEL ${end.yearText}`;
  }

  return `PERIODO DEL ${start.dayText} DE ${start.monthText} DEL ${start.yearText} AL ${end.dayText} DE ${end.monthText} DEL ${end.yearText}`;
}

/** Determina si el puntaje total corresponde a un proveedor CONFIABLE o NO CONFIABLE. */
export function classifyEvaluationResult(
  total: number,
): ProviderEvaluationResult {
  return total >= RELIABLE_SCORE_THRESHOLD ? 'CONFIABLE' : 'NO CONFIABLE';
}

/** Construye el reporte compartido entre la vista previa JSON y el archivo Excel. */
export function buildProviderEvaluationReport(
  period: ProviderEvaluationPeriod,
  sourceRows: ProviderEvaluationSourceRow[],
): ProviderEvaluationReport {
  return {
    startDate: period.startDate,
    endDate: period.endDate,
    periodLabel: formatPeriodLabel(period.startDate, period.endDate),
    rows: sourceRows.map((row) => ({
      ...row,
      result: classifyEvaluationResult(row.total),
    })),
  };
}
