// Todo el dinero del sistema lleva hasta 4 decimales (decisión 20-dic).
export const MONEY_DECIMALS = 4;
// Unidades mínimas de dinero en un peso: 0.0001.
export const MONEY_UNITS_PER_PESO = 10 ** MONEY_DECIMALS;
// Importe más chico mayor a 0 que se puede capturar.
export const MIN_POSITIVE_AMOUNT = 1 / MONEY_UNITS_PER_PESO;
// Precio unitario más alto que se acepta: 6 enteros y 4 decimales.
export const MAX_UNIT_PRICE = 999999.9999;
// Importe más alto que cabe en DECIMAL(14,4): 10 enteros y 4 decimales.
export const MAX_MONEY_AMOUNT = 9999999999.9999;
// Al mostrar dinero salen al menos 2 decimales y hasta 4 solo si los trae.
const MONEY_MIN_DISPLAY_DECIMALS = 2;

// Redondeo a la unidad mínima de dinero (4 decimales).
export function roundMoney(value: number): number {
  return (
    Math.round((value + Number.EPSILON) * MONEY_UNITS_PER_PESO) /
    MONEY_UNITS_PER_PESO
  );
}

const MXN = new Intl.NumberFormat('es-MX', {
  style: 'currency',
  currency: 'MXN',
  minimumFractionDigits: MONEY_MIN_DISPLAY_DECIMALS,
  maximumFractionDigits: MONEY_DECIMALS,
});

export function formatMoney(value: number): string {
  return MXN.format(value);
}
