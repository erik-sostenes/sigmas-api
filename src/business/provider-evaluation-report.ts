import { SPANISH_MONTHS, type ReportPeriod } from './report-period';

// Umbral mínimo sobre el puntaje total (0–45) para clasificar como CONFIABLE.
export const RELIABLE_SCORE_THRESHOLD = 6;

export type ProviderEvaluationResult = 'CONFIABLE' | 'NO CONFIABLE';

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
  period: ReportPeriod,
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
