// Zona horaria de la institución. Los días que calcula el sistema (fecha de la
// solicitud, fecha del Cuadro Comparativo) salen en esta zona, sin depender de
// la zona horaria del servidor donde corra la API.
export const INSTITUTION_TIME_ZONE = 'America/Mexico_City';

const DATE_PARTS = new Intl.DateTimeFormat('en-US', {
  timeZone: INSTITUTION_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

// Día de un instante en la zona de la institución, como 'YYYY-MM-DD'.
export function toInstitutionDateOnly(date: Date): string {
  const parts = Object.fromEntries(
    DATE_PARTS.formatToParts(date).map(({ type, value }) => [type, value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}`;
}
