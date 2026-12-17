// Datos del RAAS que Recursos Materiales captura a mano por solicitud
// (docs/BUSINESS_RULES.md, sección 17). Las demás columnas salen del sistema.

export const RAAS_PAYMENT_METHODS = ['PPD', 'PUE'] as const;
export type RaasPaymentMethod = (typeof RAAS_PAYMENT_METHODS)[number];

export const RAAS_ENTRY_TEXT_MAX_LENGTH = 255;
export const RAAS_PENALTY_PERCENTAGE_MAX = 100;

export type RaasEntryFieldType =
  'text' | 'date' | 'money' | 'percentage' | 'paymentMethod';

interface RaasEntryField {
  key: string;
  // Columna del Excel donde se escribe.
  column: string;
  type: RaasEntryFieldType;
}

// Campos capturados, en el orden de las columnas del Excel.
export const RAAS_ENTRY_FIELDS = [
  { key: 'budgetBranch', column: 'D', type: 'text' },
  { key: 'budgetUnit', column: 'E', type: 'text' },
  { key: 'budgetCategory', column: 'F', type: 'text' },
  { key: 'expenseObject', column: 'G', type: 'text' },
  { key: 'budgetProject', column: 'H', type: 'text' },
  { key: 'authorizationLetterNumber', column: 'I', type: 'text' },
  { key: 'contractNumber', column: 'J', type: 'text' },
  { key: 'contractDate', column: 'K', type: 'date' },
  { key: 'validityStartDate', column: 'L', type: 'date' },
  { key: 'validityEndDate', column: 'M', type: 'date' },
  { key: 'legalRepresentative', column: 'N', type: 'text' },
  { key: 'paymentMethod', column: 'AL', type: 'paymentMethod' },
  { key: 'completionStatus', column: 'AN', type: 'text' },
  { key: 'invoiceDate', column: 'AP', type: 'date' },
  { key: 'invoiceFolio', column: 'AQ', type: 'text' },
  { key: 'invoiceNumber', column: 'AR', type: 'text' },
  { key: 'invoiceFiscalFolio', column: 'AS', type: 'text' },
  { key: 'financialResourcesDeliveryDate', column: 'AZ', type: 'date' },
  { key: 'planningDeliveryDate', column: 'BA', type: 'date' },
  { key: 'contractSigningDate', column: 'BB', type: 'date' },
  { key: 'contractExpirationDate', column: 'BC', type: 'date' },
  { key: 'goodsDeliveryDate', column: 'BD', type: 'date' },
  { key: 'advanceAmount', column: 'BE', type: 'money' },
  { key: 'paymentPolicy', column: 'BF', type: 'text' },
  { key: 'paymentAmount', column: 'BG', type: 'money' },
  { key: 'paymentDate', column: 'BH', type: 'date' },
  { key: 'penaltyPercentage', column: 'BJ', type: 'percentage' },
  { key: 'penaltyAmount', column: 'BK', type: 'money' },
  { key: 'advanceGuaranteeAmount', column: 'BL', type: 'money' },
  { key: 'hiddenDefectsGuaranteeAmount', column: 'BM', type: 'money' },
  { key: 'performanceGuaranteeAmount', column: 'BN', type: 'money' },
  { key: 'committedAmount', column: 'BO', type: 'money' },
  { key: 'accruedAmount', column: 'BP', type: 'money' },
  { key: 'paidAmount', column: 'BQ', type: 'money' },
] as const satisfies readonly RaasEntryField[];

export type RaasEntryKey = (typeof RAAS_ENTRY_FIELDS)[number]['key'];

// Texto, fecha 'YYYY-MM-DD', importe o porcentaje; null si no se ha capturado.
export type RaasEntryValue = string | number | null;
export type RaasEntry = Record<RaasEntryKey, RaasEntryValue>;

// Entrada sin capturar: todos los campos en null.
export function emptyRaasEntry(): RaasEntry {
  return Object.fromEntries(
    RAAS_ENTRY_FIELDS.map((field) => [field.key, null]),
  ) as RaasEntry;
}

// Cuántos campos faltan por capturar; la bandeja del RAAS lo muestra por solicitud.
export function countPendingRaasEntryFields(entry: RaasEntry): number {
  return RAAS_ENTRY_FIELDS.filter((field) => entry[field.key] === null).length;
}
