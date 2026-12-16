// Precio unitario más alto que se acepta: 6 enteros y 2 decimales.
export const MAX_UNIT_PRICE = 999999.99;

// Redondeo a centavos para importes en pesos.
export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

const MXN = new Intl.NumberFormat('es-MX', {
  style: 'currency',
  currency: 'MXN',
});

export function formatMoney(value: number): string {
  return MXN.format(value);
}
