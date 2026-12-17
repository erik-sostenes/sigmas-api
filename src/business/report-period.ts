import { InvalidReportPeriodError } from './report-period.errors';

// Fecha de calendario 'YYYY-MM-DD', como la manda el selector de fechas del front.
export const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

export const SPANISH_MONTHS = [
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

/** Rango de fechas (inclusivo) que piden los reportes. */
export interface ReportPeriod {
  startDate: string;
  endDate: string;
}

export function isCalendarDate(value: string): boolean {
  const match = ISO_DATE_PATTERN.exec(value);
  if (!match) {
    return false;
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const utcDate = new Date(Date.UTC(year, month - 1, day));

  return (
    utcDate.getUTCFullYear() === year &&
    utcDate.getUTCMonth() + 1 === month &&
    utcDate.getUTCDate() === day
  );
}

function parseCalendarDate(raw: string, label: string): string {
  const normalized = raw.trim();
  if (!isCalendarDate(normalized)) {
    throw new InvalidReportPeriodError(`La ${label} no es válida.`);
  }
  return normalized;
}

/** Valida el rango de fechas de un reporte y devuelve sus valores normalizados. */
export function validateReportPeriod(period: ReportPeriod): ReportPeriod {
  const startDate = parseCalendarDate(period.startDate, 'fecha inicial');
  const endDate = parseCalendarDate(period.endDate, 'fecha final');

  if (startDate > endDate) {
    throw new InvalidReportPeriodError(
      'La fecha inicial no puede ser posterior a la fecha final.',
    );
  }

  return { startDate, endDate };
}
