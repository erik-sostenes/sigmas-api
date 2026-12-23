import { formatMoney, MAX_MONEY_AMOUNT, MONEY_DECIMALS } from './money';
import { InvalidPurchaseRequestError } from './purchase-request.errors';
import { isCalendarDate } from './report-period';

// Datos del RAAS que Recursos Materiales captura a mano por solicitud
// (docs/BUSINESS_RULES.md, sección 17). Las demás columnas salen del sistema.

const RAAS_PAYMENT_METHODS = ['PPD', 'PUE'] as const;
type RaasPaymentMethod = (typeof RAAS_PAYMENT_METHODS)[number];

const RAAS_ENTRY_TEXT_MAX_LENGTH = 255;
const RAAS_PENALTY_PERCENTAGE_MAX = 100;
// El porcentaje de penalización conserva 2 decimales.
const PERCENTAGE_DECIMALS = 2;

export type RaasEntryFieldType =
  'text' | 'date' | 'money' | 'percentage' | 'paymentMethod' | 'check';

// Nombre del campo de la cuenta bancaria; es la del instituto, no la del proveedor.
export const INSTITUTE_BANK_ACCOUNT_LABEL = 'Cuenta bancaria del ITSOEH';

interface RaasEntryField {
  key: string;
  // Nombre del campo en los mensajes de error.
  label: string;
  // Columna del Excel donde se escribe.
  column: string;
  type: RaasEntryFieldType;
}

// Campos capturados, en el orden de las columnas del Excel.
export const RAAS_ENTRY_FIELDS = [
  { key: 'budgetBranch', label: 'RM (Ramo)', column: 'D', type: 'text' },
  {
    key: 'budgetUnit',
    label: 'UP (Unidad presupuestal)',
    column: 'E',
    type: 'text',
  },
  { key: 'budgetCategory', label: 'Rubro', column: 'F', type: 'text' },
  {
    key: 'expenseObject',
    label: 'Objeto del gasto',
    column: 'G',
    type: 'text',
  },
  { key: 'budgetProject', label: 'Proyecto', column: 'H', type: 'text' },
  {
    key: 'authorizationLetterNumber',
    label: 'Número de oficio de autorización',
    column: 'I',
    type: 'text',
  },
  {
    key: 'contractNumber',
    label: 'Número de contrato',
    column: 'J',
    type: 'text',
  },
  {
    key: 'contractDate',
    label: 'Fecha del contrato',
    column: 'K',
    type: 'date',
  },
  {
    key: 'validityStartDate',
    label: 'Inicio de vigencia',
    column: 'L',
    type: 'date',
  },
  {
    key: 'validityEndDate',
    label: 'Término de vigencia',
    column: 'M',
    type: 'date',
  },
  {
    key: 'legalRepresentative',
    label: 'Representante legal',
    column: 'N',
    type: 'text',
  },
  {
    key: 'paymentMethod',
    label: 'Método de pago',
    column: 'AL',
    type: 'paymentMethod',
  },
  { key: 'invoiceDate', label: 'Fecha de factura', column: 'AO', type: 'date' },
  {
    key: 'invoiceFolio',
    label: 'Folio de factura',
    column: 'AP',
    type: 'text',
  },
  {
    key: 'invoiceNumber',
    label: 'Número de factura',
    column: 'AQ',
    type: 'text',
  },
  {
    key: 'invoiceFiscalFolio',
    label: 'Folio fiscal',
    column: 'AR',
    type: 'text',
  },
  {
    key: 'financialResourcesDeliveryDate',
    label: 'Fecha de entrega a Recursos Financieros',
    column: 'AY',
    type: 'date',
  },
  {
    key: 'contractSigningDate',
    label: 'Fecha de contrato',
    column: 'AZ',
    type: 'date',
  },
  {
    key: 'contractExpirationDate',
    label: 'Fecha de vencimiento del contrato',
    column: 'BA',
    type: 'date',
  },
  {
    key: 'goodsDeliveryDate',
    label: 'Fecha de entrega del bien o servicio',
    column: 'BB',
    type: 'date',
  },
  {
    key: 'advanceAmount',
    label: 'Monto de anticipo',
    column: 'BC',
    type: 'money',
  },
  { key: 'paymentPolicy', label: 'Póliza', column: 'BD', type: 'text' },
  { key: 'paymentDate', label: 'Fecha del pago', column: 'BG', type: 'date' },
  {
    key: 'instituteBankAccount',
    label: INSTITUTE_BANK_ACCOUNT_LABEL,
    column: 'BH',
    type: 'text',
  },
  {
    key: 'penaltyPercentage',
    label: 'Penalización (%)',
    column: 'BI',
    type: 'percentage',
  },
  {
    key: 'penaltyAmount',
    label: 'Penalización ($)',
    column: 'BJ',
    type: 'money',
  },
  {
    key: 'advanceGuaranteeAmount',
    label: 'Garantía de anticipo',
    column: 'BK',
    type: 'money',
  },
  {
    key: 'hiddenDefectsGuaranteeAmount',
    label: 'Garantía de vicios ocultos',
    column: 'BL',
    type: 'money',
  },
  {
    key: 'performanceGuaranteeAmount',
    label: 'Garantía de cumplimiento de contrato',
    column: 'BM',
    type: 'money',
  },
  { key: 'committed', label: 'Comprometido', column: 'BN', type: 'check' },
  { key: 'accrued', label: 'Devengado', column: 'BO', type: 'check' },
  { key: 'paid', label: 'Pagado', column: 'BP', type: 'check' },
] as const satisfies readonly RaasEntryField[];

export type RaasEntryKey = (typeof RAAS_ENTRY_FIELDS)[number]['key'];

// Texto, fecha 'YYYY-MM-DD', importe o porcentaje (null si no se ha
// capturado), o casilla marcada o no.
export type RaasEntryValue = string | number | boolean | null;
export type RaasEntry = Record<RaasEntryKey, RaasEntryValue>;

type RaasEntryFieldDefinition = (typeof RAAS_ENTRY_FIELDS)[number];

// Una casilla sin marcar es que aún no; no es un dato que falte.
function isCheckField(field: RaasEntryFieldDefinition): boolean {
  return field.type === 'check';
}

// Entrada sin capturar: campos en null y casillas sin marcar.
export function emptyRaasEntry(): RaasEntry {
  return Object.fromEntries(
    RAAS_ENTRY_FIELDS.map((field) => [
      field.key,
      isCheckField(field) ? false : null,
    ]),
  ) as RaasEntry;
}

// Cuántos campos faltan por capturar; la bandeja del RAAS lo muestra por
// solicitud. Las casillas no cuentan.
export function countPendingRaasEntryFields(entry: RaasEntry): number {
  return RAAS_ENTRY_FIELDS.filter(
    (field) => !isCheckField(field) && entry[field.key] === null,
  ).length;
}

const RAAS_ENTRY_KEYS = new Set<string>(
  RAAS_ENTRY_FIELDS.map((field) => field.key),
);

function invalidField(
  field: RaasEntryFieldDefinition,
  rule: string,
): InvalidPurchaseRequestError {
  return new InvalidPurchaseRequestError(`${field.label} ${rule}`);
}

function parseText(field: RaasEntryFieldDefinition, value: unknown): string {
  if (typeof value !== 'string') {
    throw invalidField(field, 'debe ser texto.');
  }
  const text = value.trim();
  if (text.length > RAAS_ENTRY_TEXT_MAX_LENGTH) {
    throw invalidField(
      field,
      `no puede exceder ${RAAS_ENTRY_TEXT_MAX_LENGTH} caracteres.`,
    );
  }
  return text;
}

function parseDate(field: RaasEntryFieldDefinition, value: unknown): string {
  if (typeof value !== 'string' || !isCalendarDate(value)) {
    throw invalidField(field, 'debe ser una fecha válida (AAAA-MM-DD).');
  }
  return value;
}

function parsePaymentMethod(
  field: RaasEntryFieldDefinition,
  value: unknown,
): RaasPaymentMethod {
  const method = RAAS_PAYMENT_METHODS.find((option) => option === value);
  if (!method) {
    throw invalidField(field, `debe ser ${RAAS_PAYMENT_METHODS.join(' o ')}.`);
  }
  return method;
}

// Mensaje de cada tipo numérico cuando el valor no es válido.
const MONEY_RULE = `debe ser un importe entre ${formatMoney(0)} y ${formatMoney(MAX_MONEY_AMOUNT)} con máximo ${MONEY_DECIMALS} decimales.`;
const PERCENTAGE_RULE = `debe ser un porcentaje entre 0 y ${RAAS_PENALTY_PERCENTAGE_MAX} con máximo ${PERCENTAGE_DECIMALS} decimales.`;

function parseAmount(
  field: RaasEntryFieldDefinition,
  value: unknown,
  max: number,
  decimals: number,
  rule: string,
): number {
  const factor = 10 ** decimals;
  if (
    typeof value !== 'number' ||
    !Number.isFinite(value) ||
    value < 0 ||
    value > max ||
    Math.round(value * factor) / factor !== value
  ) {
    throw invalidField(field, rule);
  }
  return value;
}

// Ausente o null es sin marcar.
function parseCheck(field: RaasEntryFieldDefinition, value: unknown): boolean {
  if (value === undefined || value === null) {
    return false;
  }
  if (typeof value !== 'boolean') {
    throw invalidField(field, 'debe ser verdadero o falso.');
  }
  return value;
}

function parseFieldValue(
  field: RaasEntryFieldDefinition,
  value: unknown,
): RaasEntryValue {
  if (field.type === 'check') {
    return parseCheck(field, value);
  }
  if (value === undefined || value === null) {
    return null;
  }
  if (typeof value === 'string' && value.trim() === '') {
    return null;
  }

  switch (field.type) {
    case 'text':
      return parseText(field, value);
    case 'date':
      return parseDate(field, value);
    case 'paymentMethod':
      return parsePaymentMethod(field, value);
    case 'money':
      return parseAmount(
        field,
        value,
        MAX_MONEY_AMOUNT,
        MONEY_DECIMALS,
        MONEY_RULE,
      );
    case 'percentage':
      return parseAmount(
        field,
        value,
        RAAS_PENALTY_PERCENTAGE_MAX,
        PERCENTAGE_DECIMALS,
        PERCENTAGE_RULE,
      );
  }
}

// Valida lo que captura Recursos Materiales. Un campo ausente o vacío se
// guarda como null (una casilla, sin marcar); un campo que no es del RAAS se
// rechaza.
export function parseRaasEntry(raw: Record<string, unknown>): RaasEntry {
  const unknownKey = Object.keys(raw).find((key) => !RAAS_ENTRY_KEYS.has(key));
  if (unknownKey) {
    throw new InvalidPurchaseRequestError(
      `El campo '${unknownKey}' no pertenece al RAAS.`,
    );
  }

  const entry = emptyRaasEntry();
  for (const field of RAAS_ENTRY_FIELDS) {
    entry[field.key] = parseFieldValue(field, raw[field.key]);
  }
  assertValidityPeriod(entry);
  return entry;
}

function fieldByKey(key: RaasEntryKey): RaasEntryFieldDefinition {
  return RAAS_ENTRY_FIELDS.find((field) => field.key === key)!;
}

// RA-14a: con las dos fechas capturadas, la vigencia no puede terminar antes
// de empezar. Las fechas 'AAAA-MM-DD' se comparan como texto.
function assertValidityPeriod(entry: RaasEntry): void {
  const start = entry.validityStartDate;
  const end = entry.validityEndDate;
  if (typeof start === 'string' && typeof end === 'string' && end < start) {
    throw invalidField(
      fieldByKey('validityEndDate'),
      `no puede ser anterior a ${fieldByKey('validityStartDate').label}.`,
    );
  }
}
