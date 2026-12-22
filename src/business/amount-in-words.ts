import { MONEY_UNITS_PER_PESO, roundMoney } from './money';

// Cantidad con letra para documentos oficiales (campo 21 de la Orden de compra):
// 11718.2 → "ONCE MIL SETECIENTOS DIECIOCHO PESOS 20/100 M.N."

const UNITS = [
  '',
  'UN',
  'DOS',
  'TRES',
  'CUATRO',
  'CINCO',
  'SEIS',
  'SIETE',
  'OCHO',
  'NUEVE',
  'DIEZ',
  'ONCE',
  'DOCE',
  'TRECE',
  'CATORCE',
  'QUINCE',
  'DIECISÉIS',
  'DIECISIETE',
  'DIECIOCHO',
  'DIECINUEVE',
  'VEINTE',
  'VEINTIÚN',
  'VEINTIDÓS',
  'VEINTITRÉS',
  'VEINTICUATRO',
  'VEINTICINCO',
  'VEINTISÉIS',
  'VEINTISIETE',
  'VEINTIOCHO',
  'VEINTINUEVE',
];
const TENS = [
  '',
  '',
  '',
  'TREINTA',
  'CUARENTA',
  'CINCUENTA',
  'SESENTA',
  'SETENTA',
  'OCHENTA',
  'NOVENTA',
];
const HUNDREDS = [
  '',
  'CIENTO',
  'DOSCIENTOS',
  'TRESCIENTOS',
  'CUATROCIENTOS',
  'QUINIENTOS',
  'SEISCIENTOS',
  'SETECIENTOS',
  'OCHOCIENTOS',
  'NOVECIENTOS',
];

function belowHundred(n: number): string {
  if (n < UNITS.length) return UNITS[n];
  const units = n % 10;
  const tens = TENS[Math.floor(n / 10)];
  return units ? `${tens} Y ${UNITS[units]}` : tens;
}

function belowThousand(n: number): string {
  if (n === 100) return 'CIEN';
  return [HUNDREDS[Math.floor(n / 100)], belowHundred(n % 100)]
    .filter(Boolean)
    .join(' ');
}

function integerInWords(n: number): string {
  if (n === 0) return 'CERO';
  const millions = Math.floor(n / 1_000_000);
  const thousands = Math.floor((n % 1_000_000) / 1000);
  const rest = n % 1000;
  const parts: string[] = [];
  if (millions) {
    parts.push(
      millions === 1 ? 'UN MILLÓN' : `${integerInWords(millions)} MILLONES`,
    );
  }
  if (thousands) {
    parts.push(thousands === 1 ? 'MIL' : `${belowThousand(thousands)} MIL`);
  }
  if (rest) parts.push(belowThousand(rest));
  return parts.join(' ');
}

export function amountInWords(amount: number): string {
  const units = Math.round(roundMoney(amount) * MONEY_UNITS_PER_PESO);
  const cents = Math.round(units / 100);
  const pesos = Math.floor(cents / 100);
  const fraction = String(cents % 100).padStart(2, '0');
  // "UN MILLÓN DE PESOS", pero "UN MILLÓN CIEN PESOS".
  const currency =
    pesos === 1
      ? 'PESO'
      : pesos > 0 && pesos % 1_000_000 === 0
        ? 'DE PESOS'
        : 'PESOS';
  return `${integerInWords(pesos)} ${currency} ${fraction}/100 M.N.`;
}
