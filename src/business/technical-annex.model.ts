import type { PurchaseType } from './purchase-request.model';
import { TechnicalAnnexValidationError } from './technical-annex.errors';
import {
  formatMoney,
  MAX_MONEY_AMOUNT,
  MONEY_DECIMALS,
  roundMoney,
} from './money';

export const TECHNICAL_ANNEX_PURCHASE_TYPES: readonly PurchaseType[] = [
  'COMPRA_INVITACION',
  'COMPRA_LICITACION',
];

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

// Artículo de la solicitud del que sale cada renglón del anexo (AT-14, AT-15).
export interface TechnicalAnnexProductReference {
  id: string;
  quantity: number;
  description: string;
  estimatedAmount: number;
}

export interface TechnicalAnnexItemAssignmentInput {
  productItemId: string;
  requestComponentId: string;
  amount?: number;
}

export interface TechnicalAnnexHeaderInput {
  educationalProgram?: string | null;
  projectCode?: string | null;
  projectName?: string | null;
  resourceScheduleMonth?: string | null;
  subtotal: number;
  iva?: number | null;
  itemAssignments?: TechnicalAnnexItemAssignmentInput[];
}

export interface ComputedTechnicalAnnexItem {
  productItemId: string;
  requestComponentId: string;
  technicalSpecifications: string;
  unitPrice: number;
  amount: number;
}

export interface ComputedTechnicalAnnex {
  educationalProgram: string | null;
  projectCode: string | null;
  projectName: string | null;
  resourceScheduleMonth: string | null;
  subtotal: number;
  iva: number;
  total: number;
  items: ComputedTechnicalAnnexItem[];
}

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

function normalizeMoneyInput(
  value: number | null | undefined,
  fieldLabel: string,
): number {
  if (value === undefined || value === null) {
    return 0;
  }
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0) {
    throw new TechnicalAnnexValidationError(
      `${fieldLabel} debe ser un monto mayor o igual a 0.`,
    );
  }
  if (roundMoney(parsed) !== parsed) {
    throw new TechnicalAnnexValidationError(
      `${fieldLabel} no puede tener más de ${MONEY_DECIMALS} decimales.`,
    );
  }
  if (parsed > MAX_MONEY_AMOUNT) {
    throw new TechnicalAnnexValidationError(
      `${fieldLabel} no puede ser mayor a ${formatMoney(MAX_MONEY_AMOUNT)}.`,
    );
  }
  return roundMoney(parsed);
}

// El subtotal es obligatorio y mayor a 0 (decisión 21-dic).
function normalizeRequiredSubtotal(value: number | null | undefined): number {
  const subtotal = normalizeMoneyInput(value, 'El subtotal');
  if (subtotal <= 0) {
    throw new TechnicalAnnexValidationError(
      'El subtotal es obligatorio y debe ser mayor a 0.',
    );
  }
  return subtotal;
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

type ResolvedAssignment = {
  requestComponentId: string;
  amount: number | undefined;
};

function resolveItemAssignments(
  productItems: TechnicalAnnexProductReference[],
  distributionRowIds: string[],
  rawAssignments?: TechnicalAnnexItemAssignmentInput[],
): Map<string, ResolvedAssignment[]> {
  const validDistributionIds = new Set(distributionRowIds);
  const assignmentsByProduct = new Map<string, ResolvedAssignment[]>();

  if (
    distributionRowIds.length === 1 &&
    (!rawAssignments || rawAssignments.length === 0)
  ) {
    const onlyDistributionId = distributionRowIds[0];
    for (const item of productItems) {
      assignmentsByProduct.set(item.id, [
        { requestComponentId: onlyDistributionId, amount: undefined },
      ]);
    }
    return assignmentsByProduct;
  }

  if (!rawAssignments || rawAssignments.length === 0) {
    throw new TechnicalAnnexValidationError(
      'Debes asignar cada partida a un componente o distribución presupuestal.',
    );
  }

  const validProductIds = new Set(productItems.map((item) => item.id));
  const coveredDistributionIds = new Set<string>();
  const seenPairs = new Set<string>();

  for (const entry of rawAssignments) {
    if (!validProductIds.has(entry.productItemId)) {
      throw new TechnicalAnnexValidationError(
        'Una de las partidas asignadas no pertenece a la solicitud.',
      );
    }
    if (!validDistributionIds.has(entry.requestComponentId)) {
      throw new TechnicalAnnexValidationError(
        'Una de las distribuciones seleccionadas no pertenece a la solicitud.',
      );
    }
    const pairKey = `${entry.productItemId}:${entry.requestComponentId}`;
    if (seenPairs.has(pairKey)) {
      throw new TechnicalAnnexValidationError(
        'No puedes repetir la misma distribución en una misma partida.',
      );
    }
    seenPairs.add(pairKey);

    const list = assignmentsByProduct.get(entry.productItemId) ?? [];
    list.push({
      requestComponentId: entry.requestComponentId,
      amount: entry.amount,
    });
    assignmentsByProduct.set(entry.productItemId, list);
    coveredDistributionIds.add(entry.requestComponentId);
  }

  if (assignmentsByProduct.size !== productItems.length) {
    throw new TechnicalAnnexValidationError(
      'Todas las partidas de la solicitud deben quedar asignadas a una distribución.',
    );
  }

  if (coveredDistributionIds.size !== distributionRowIds.length) {
    throw new TechnicalAnnexValidationError(
      'Cada distribución presupuestal de la solicitud debe tener al menos una partida asignada.',
    );
  }

  return assignmentsByProduct;
}

/**
 * Valida los campos opcionales y montos globales, y arma los renglones del Anexo Técnico.
 * Los renglones salen de la solicitud: especificaciones = descripción del producto y
 * P.U. = importe estimado ÷ cantidad. Cada partida se asigna a una distribución o se
 * desglosa en varias filas (una por distribución) cuadrando exacto con su importe estimado.
 */
export function validateAndComputeTechnicalAnnex(
  headerInput: TechnicalAnnexHeaderInput,
  productItems: TechnicalAnnexProductReference[],
  distributionRowIds: string[],
): ComputedTechnicalAnnex {
  if (productItems.length === 0) {
    throw new TechnicalAnnexValidationError(
      'La solicitud no tiene artículos para el anexo técnico.',
    );
  }
  if (distributionRowIds.length === 0) {
    throw new TechnicalAnnexValidationError(
      'La solicitud no tiene distribuciones presupuestales para el anexo técnico.',
    );
  }

  const assignmentsByProduct = resolveItemAssignments(
    productItems,
    distributionRowIds,
    headerInput.itemAssignments,
  );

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
  const subtotal = normalizeRequiredSubtotal(headerInput.subtotal);
  const iva = normalizeMoneyInput(headerInput.iva, 'El IVA');
  const total = roundMoney(subtotal + iva);
  if (total > MAX_MONEY_AMOUNT) {
    throw new TechnicalAnnexValidationError(
      `El total no puede ser mayor a ${formatMoney(MAX_MONEY_AMOUNT)}.`,
    );
  }

  return {
    educationalProgram,
    projectCode,
    projectName,
    resourceScheduleMonth,
    subtotal,
    iva,
    total,
    items: productItems.flatMap((product) =>
      computeItemsFromProduct(product, assignmentsByProduct.get(product.id)!),
    ),
  };
}

function computeItemsFromProduct(
  product: TechnicalAnnexProductReference,
  entries: ResolvedAssignment[],
): ComputedTechnicalAnnexItem[] {
  const unitPrice = roundMoney(product.estimatedAmount / product.quantity);
  const technicalSpecifications = product.description.trim();
  const expectedTotal = roundMoney(product.estimatedAmount);

  if (entries.length === 1) {
    const [entry] = entries;
    let amount = expectedTotal;
    if (entry.amount !== undefined) {
      const provided = normalizeMoneyInput(entry.amount, 'El importe asignado');
      if (provided <= 0) {
        throw new TechnicalAnnexValidationError(
          'El importe asignado debe ser mayor a 0.',
        );
      }
      if (provided !== expectedTotal) {
        throw new TechnicalAnnexValidationError(
          `El importe asignado a la partida (${formatMoney(provided)}) debe coincidir con su importe estimado (${formatMoney(expectedTotal)}).`,
        );
      }
      amount = provided;
    }
    return [
      {
        productItemId: product.id,
        requestComponentId: entry.requestComponentId,
        technicalSpecifications,
        unitPrice,
        amount,
      },
    ];
  }

  let sum = 0;
  const computed: ComputedTechnicalAnnexItem[] = [];
  for (const entry of entries) {
    if (entry.amount === undefined) {
      throw new TechnicalAnnexValidationError(
        'Cuando una partida se divide entre varias distribuciones, cada fila debe indicar un importe mayor a 0.',
      );
    }
    const amount = normalizeMoneyInput(entry.amount, 'El importe asignado');
    if (amount <= 0) {
      throw new TechnicalAnnexValidationError(
        'El importe asignado de cada distribución debe ser mayor a 0.',
      );
    }
    sum = roundMoney(sum + amount);
    computed.push({
      productItemId: product.id,
      requestComponentId: entry.requestComponentId,
      technicalSpecifications,
      unitPrice,
      amount,
    });
  }

  if (sum !== expectedTotal) {
    throw new TechnicalAnnexValidationError(
      `La suma de los importes asignados a la partida (${formatMoney(sum)}) no coincide con su importe estimado (${formatMoney(expectedTotal)}).`,
    );
  }

  return computed;
}
