import { PRODUCT_DESCRIPTION_MAX_LENGTH } from './product-item.model';
import type { PurchaseType } from './purchase-request.model';
import { TechnicalAnnexValidationError } from './technical-annex.errors';

export const TECHNICAL_ANNEX_PURCHASE_TYPES: readonly PurchaseType[] = [
  'COMPRA_ADJ_DIRECTA',
  'COMPRA_INVITACION',
  'COMPRA_LICITACION',
];

// Las especificaciones se precargan desde la descripción del producto.
export const TECHNICAL_SPECIFICATIONS_MAX_LENGTH =
  PRODUCT_DESCRIPTION_MAX_LENGTH;
export const EDUCATIONAL_PROGRAM_MAX_LENGTH = 150;
export const PROJECT_CODE_MAX_LENGTH = 100;
export const PROJECT_NAME_MAX_LENGTH = 255;
export const RESOURCE_SCHEDULE_MONTH_REGEX = /^\d{4}-(0[1-9]|1[0-2])$/;

const SPANISH_MONTH_ABBR = [
  'ene',
  'feb',
  'mar',
  'abr',
  'may',
  'jun',
  'jul',
  'ago',
  'sep',
  'oct',
  'nov',
  'dic',
] as const;

export interface TechnicalAnnexProductReference {
  id: string;
  quantity: number;
}

export interface TechnicalAnnexItemInput {
  productItemId: string;
  technicalSpecifications: string;
  unitPrice: number;
}

export interface TechnicalAnnexHeaderInput {
  educationalProgram?: string | null;
  projectCode?: string | null;
  projectName?: string | null;
  resourceScheduleMonth?: string | null;
}

export interface ComputedTechnicalAnnexItem {
  productItemId: string;
  technicalSpecifications: string;
  unitPrice: number;
  amount: number;
}

export interface ComputedTechnicalAnnex {
  educationalProgram: string | null;
  projectCode: string | null;
  projectName: string | null;
  resourceScheduleMonth: string | null;
  items: ComputedTechnicalAnnexItem[];
}

const roundMoney = (value: number): number =>
  Math.round((value + Number.EPSILON) * 100) / 100;

const hasAtMostTwoDecimals = (value: number): boolean =>
  Math.abs(value * 100 - Math.round(value * 100)) <= 1e-6;

function normalizeOptionalText(
  value: string | null | undefined,
  fieldLabel: string,
  maxLength: number,
): string | null {
  if (value === undefined || value === null) {
    return null;
  }
  const trimmed = String(value).trim();
  if (!trimmed) {
    return null;
  }
  if (trimmed.length > maxLength) {
    throw new TechnicalAnnexValidationError(
      `${fieldLabel} no puede exceder ${maxLength} caracteres.`,
    );
  }
  return trimmed;
}

function normalizeResourceScheduleMonth(
  month: string | null | undefined,
): string | null {
  if (month === undefined || month === null) {
    return null;
  }
  const trimmed = String(month).trim();
  if (!trimmed) {
    return null;
  }
  if (!RESOURCE_SCHEDULE_MONTH_REGEX.test(trimmed)) {
    throw new TechnicalAnnexValidationError(
      'El mes de programación del recurso debe tener formato YYYY-MM (por ejemplo, 2026-08).',
    );
  }
  return trimmed;
}

/**
 * Formatea un mes `YYYY-MM` al formato corto en español `mmm-aa` (ej. `2026-08` -> `ago-26`).
 * Devuelve cadena vacía si el valor es nulo, vacío o inválido.
 */
export function formatResourceScheduleMonth(
  month: string | null | undefined,
): string {
  if (!month || !RESOURCE_SCHEDULE_MONTH_REGEX.test(month)) {
    return '';
  }
  const [yearPart, monthPart] = month.split('-');
  const monthIndex = Number(monthPart) - 1;
  const abbr = SPANISH_MONTH_ABBR[monthIndex];
  if (!abbr) {
    return '';
  }
  return `${abbr}-${yearPart.slice(-2)}`;
}

/**
 * Valida y calcula los renglones y campos opcionales del Anexo Técnico (AT-13 a AT-17).
 * Respeta el orden original de `productItems` y omite totales (Subtotal/IVA/Total, AT-16).
 */
export function validateAndComputeTechnicalAnnex(
  headerInput: TechnicalAnnexHeaderInput,
  itemsInput: TechnicalAnnexItemInput[],
  productItems: TechnicalAnnexProductReference[],
): ComputedTechnicalAnnex {
  if (productItems.length === 0) {
    throw new TechnicalAnnexValidationError(
      'La solicitud no tiene artículos para el anexo técnico.',
    );
  }

  const educationalProgram = normalizeOptionalText(
    headerInput.educationalProgram,
    'El P.E.',
    EDUCATIONAL_PROGRAM_MAX_LENGTH,
  );
  const projectCode = normalizeOptionalText(
    headerInput.projectCode,
    'La clave de proyecto',
    PROJECT_CODE_MAX_LENGTH,
  );
  const projectName = normalizeOptionalText(
    headerInput.projectName,
    'El nombre del proyecto',
    PROJECT_NAME_MAX_LENGTH,
  );
  const resourceScheduleMonth = normalizeResourceScheduleMonth(
    headerInput.resourceScheduleMonth,
  );

  const productIds = new Set(productItems.map((p) => p.id));
  const inputMap = new Map<string, TechnicalAnnexItemInput>();

  for (const item of itemsInput ?? []) {
    if (!productIds.has(item.productItemId)) {
      throw new TechnicalAnnexValidationError(
        `El artículo '${item.productItemId}' no pertenece a esta solicitud.`,
      );
    }
    if (inputMap.has(item.productItemId)) {
      throw new TechnicalAnnexValidationError(
        'No se pueden repetir artículos en el anexo técnico.',
      );
    }
    inputMap.set(item.productItemId, item);
  }

  if (inputMap.size !== productItems.length) {
    throw new TechnicalAnnexValidationError(
      'El anexo técnico debe incluir todos los artículos de la solicitud.',
    );
  }

  const computedItems: ComputedTechnicalAnnexItem[] = [];
  for (const prod of productItems) {
    const entry = inputMap.get(prod.id)!;
    const technicalSpecifications = String(
      entry.technicalSpecifications ?? '',
    ).trim();
    if (!technicalSpecifications) {
      throw new TechnicalAnnexValidationError(
        'Las especificaciones técnicas de cada artículo son obligatorias.',
      );
    }
    if (technicalSpecifications.length > TECHNICAL_SPECIFICATIONS_MAX_LENGTH) {
      throw new TechnicalAnnexValidationError(
        `Las especificaciones técnicas no pueden exceder ${TECHNICAL_SPECIFICATIONS_MAX_LENGTH} caracteres.`,
      );
    }

    if (entry.unitPrice === null || entry.unitPrice === undefined) {
      throw new TechnicalAnnexValidationError(
        'El precio unitario (P.U.) de cada artículo es obligatorio.',
      );
    }
    const unitPrice = Number(entry.unitPrice);
    if (
      !Number.isFinite(unitPrice) ||
      unitPrice < 0 ||
      !hasAtMostTwoDecimals(unitPrice)
    ) {
      throw new TechnicalAnnexValidationError(
        'El precio unitario (P.U.) debe ser mayor o igual a $0.00 con máximo 2 decimales.',
      );
    }

    const roundedUnitPrice = roundMoney(unitPrice);
    const amount = roundMoney(prod.quantity * roundedUnitPrice);

    computedItems.push({
      productItemId: prod.id,
      technicalSpecifications,
      unitPrice: roundedUnitPrice,
      amount,
    });
  }

  return {
    educationalProgram,
    projectCode,
    projectName,
    resourceScheduleMonth,
    items: computedItems,
  };
}
