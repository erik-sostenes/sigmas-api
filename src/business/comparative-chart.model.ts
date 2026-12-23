import type { PurchaseType } from './purchase-request.model';
import { ComparativeChartValidationError } from './comparative-chart.errors';
import {
  calculateLineAmount,
  formatMoney,
  MAX_MONEY_AMOUNT,
  MAX_UNIT_PRICE,
  roundMoney,
  sumMoney,
} from './money';

export const EVALUATION_CRITERIA = [
  'PRECIO',
  'TIEMPO_ENTREGA',
  'TIEMPO_RESPUESTA',
  'FINANCIAMIENTO',
  'GARANTIA',
] as const;
export type EvaluationCriterion = (typeof EVALUATION_CRITERIA)[number];

export const EVALUATION_CRITERION_LABELS: Record<EvaluationCriterion, string> =
  {
    PRECIO: 'Precio',
    TIEMPO_ENTREGA: 'Tiempo de entrega del bien o servicio',
    TIEMPO_RESPUESTA: 'Tiempo de respuesta en la información',
    FINANCIAMIENTO: 'Financiamiento',
    GARANTIA: 'Garantía por defecto o vicio oculto',
  };

// El cuadro lleva de 1 a 3 proveedores (CC-11, decisión 20-dic).
export const CHART_MIN_PROVIDERS = 1;
export const CHART_MAX_PROVIDERS = 3;

// Mostrador no lleva Cuadro; Invitación y Licitación hacen su estudio de
// mercado fuera del sistema (CC-01).
export const COMPARATIVE_CHART_PURCHASE_TYPES: readonly PurchaseType[] = [
  'COMPRA_ADJ_DIRECTA',
];

export interface ChartProductReference {
  id: string;
  quantity: number;
}

export interface ChartItemInput {
  productItemId: string;
  unitCost: number | null;
}

export interface ChartEvaluationInput {
  criterion: EvaluationCriterion;
  score: number;
  observation: string;
}

export interface ChartColumnInput {
  providerId: number;
  iva: number;
  retentionIva?: number;
  retentionIsr?: number;
  items: ChartItemInput[];
  evaluations: ChartEvaluationInput[];
}

export interface ComputedChartItem {
  productItemId: string;
  unitCost: number | null;
  totalCost: number | null;
}

export interface ComputedChartColumn {
  position: 1 | 2 | 3;
  providerId: number;
  subtotal: number;
  iva: number;
  retentionIva: number;
  retentionIsr: number;
  total: number;
  totalScore: number;
  items: ComputedChartItem[];
  evaluations: ChartEvaluationInput[];
}

export interface ComputedComparativeChart {
  columns: ComputedChartColumn[];
  awardedProviderId: number;
  highestScore: number;
}

export function validateAndComputeComparativeChart(
  columnsInput: ChartColumnInput[],
  productItems: ChartProductReference[],
): ComputedComparativeChart {
  if (
    !Array.isArray(columnsInput) ||
    columnsInput.length < CHART_MIN_PROVIDERS ||
    columnsInput.length > CHART_MAX_PROVIDERS
  ) {
    throw new ComparativeChartValidationError(
      `Debes capturar de ${CHART_MIN_PROVIDERS} a ${CHART_MAX_PROVIDERS} proveedores distintos.`,
    );
  }

  if (productItems.length === 0) {
    throw new ComparativeChartValidationError(
      'La solicitud no tiene artículos para comparar.',
    );
  }

  const providerIds = columnsInput.map((c) => Number(c.providerId));
  if (
    providerIds.some((id) => !Number.isInteger(id) || id <= 0) ||
    new Set(providerIds).size !== providerIds.length
  ) {
    throw new ComparativeChartValidationError(
      'Los proveedores del cuadro deben ser distintos.',
    );
  }

  const productMap = new Map(productItems.map((p) => [p.id, p]));
  const computedColumns: ComputedChartColumn[] = [];

  for (const [idx, col] of columnsInput.entries()) {
    const position = (idx + 1) as 1 | 2 | 3;
    const itemInputMap = new Map<string, ChartItemInput>();
    for (const item of col.items ?? []) {
      if (!productMap.has(item.productItemId)) {
        throw new ComparativeChartValidationError(
          `El artículo '${item.productItemId}' no pertenece a esta solicitud.`,
        );
      }
      if (itemInputMap.has(item.productItemId)) {
        throw new ComparativeChartValidationError(
          `El proveedor ${position} tiene artículos repetidos.`,
        );
      }
      itemInputMap.set(item.productItemId, item);
    }

    if (itemInputMap.size !== productItems.length) {
      throw new ComparativeChartValidationError(
        `El proveedor ${position} debe incluir todos los artículos de la solicitud.`,
      );
    }

    let subtotal = 0;
    const computedItems: ComputedChartItem[] = [];

    for (const prod of productItems) {
      const entry = itemInputMap.get(prod.id)!;
      if (entry.unitCost === null || entry.unitCost === undefined) {
        computedItems.push({
          productItemId: prod.id,
          unitCost: null,
          totalCost: null,
        });
        continue;
      }

      const unitCost = Number(entry.unitCost);
      if (!Number.isFinite(unitCost) || unitCost < 0) {
        throw new ComparativeChartValidationError(
          `El proveedor ${position} tiene costos unitarios inválidos.`,
        );
      }
      const roundedUnit = roundMoney(unitCost);
      if (roundedUnit > MAX_UNIT_PRICE) {
        throw new ComparativeChartValidationError(
          `El proveedor ${position} tiene un costo unitario mayor a ${formatMoney(MAX_UNIT_PRICE)}.`,
        );
      }
      const totalCost = calculateLineAmount(prod.quantity, roundedUnit);
      if (totalCost > MAX_MONEY_AMOUNT) {
        throw new ComparativeChartValidationError(
          `El proveedor ${position} tiene un costo total de línea mayor a ${formatMoney(MAX_MONEY_AMOUNT)}.`,
        );
      }
      subtotal = sumMoney([subtotal, totalCost]);
      if (subtotal > MAX_MONEY_AMOUNT) {
        throw new ComparativeChartValidationError(
          `El proveedor ${position} tiene un importe mayor a ${formatMoney(MAX_MONEY_AMOUNT)}.`,
        );
      }
      computedItems.push({
        productItemId: prod.id,
        unitCost: roundedUnit,
        totalCost,
      });
    }

    const iva = Number(col.iva);
    const retentionIva = Number(col.retentionIva ?? 0);
    const retentionIsr = Number(col.retentionIsr ?? 0);
    if (
      !Number.isFinite(iva) ||
      iva < 0 ||
      !Number.isFinite(retentionIva) ||
      retentionIva < 0 ||
      !Number.isFinite(retentionIsr) ||
      retentionIsr < 0
    ) {
      throw new ComparativeChartValidationError(
        `El proveedor ${position} tiene impuestos o retenciones inválidas.`,
      );
    }

    const rIva = roundMoney(iva);
    const rRetIva = roundMoney(retentionIva);
    const rRetIsr = roundMoney(retentionIsr);
    if (
      rIva > MAX_MONEY_AMOUNT ||
      rRetIva > MAX_MONEY_AMOUNT ||
      rRetIsr > MAX_MONEY_AMOUNT
    ) {
      throw new ComparativeChartValidationError(
        `El proveedor ${position} tiene impuestos o retenciones mayores a ${formatMoney(MAX_MONEY_AMOUNT)}.`,
      );
    }
    const total = sumMoney([subtotal, rIva, -rRetIva, -rRetIsr]);
    if (total < 0) {
      throw new ComparativeChartValidationError(
        `El proveedor ${position} tiene un total final menor a $0.00.`,
      );
    }
    if (total > MAX_MONEY_AMOUNT) {
      throw new ComparativeChartValidationError(
        `El proveedor ${position} tiene un total final mayor a ${formatMoney(MAX_MONEY_AMOUNT)}.`,
      );
    }

    const evalMap = new Map<EvaluationCriterion, ChartEvaluationInput>();
    for (const ev of col.evaluations ?? []) {
      if (!EVALUATION_CRITERIA.includes(ev.criterion)) {
        throw new ComparativeChartValidationError(
          `Criterio de evaluación inválido: '${String(ev.criterion)}'.`,
        );
      }
      if (evalMap.has(ev.criterion)) {
        throw new ComparativeChartValidationError(
          `El proveedor ${position} repite el criterio '${ev.criterion}'.`,
        );
      }
      evalMap.set(ev.criterion, ev);
    }

    if (evalMap.size !== EVALUATION_CRITERIA.length) {
      throw new ComparativeChartValidationError(
        `El proveedor ${position} debe evaluar los 5 criterios obligatorios.`,
      );
    }

    let totalScore = 0;
    const normalizedEvals: ChartEvaluationInput[] = [];
    for (const criterion of EVALUATION_CRITERIA) {
      const ev = evalMap.get(criterion)!;
      const score = Number(ev.score);
      if (!Number.isInteger(score) || score < 0 || score > 9) {
        throw new ComparativeChartValidationError(
          `La calificación de '${criterion}' para el proveedor ${position} debe ser un entero entre 0 y 9.`,
        );
      }
      const observation = String(ev.observation ?? '').trim();
      if (!observation) {
        throw new ComparativeChartValidationError(
          `La observación de '${criterion}' para el proveedor ${position} es obligatoria.`,
        );
      }
      if (observation.length > 500) {
        throw new ComparativeChartValidationError(
          `La observación de '${criterion}' para el proveedor ${position} no puede exceder 500 caracteres.`,
        );
      }
      totalScore += score;
      normalizedEvals.push({ criterion, score, observation });
    }

    computedColumns.push({
      position,
      providerId: Number(col.providerId),
      subtotal,
      iva: rIva,
      retentionIva: rRetIva,
      retentionIsr: rRetIsr,
      total,
      totalScore,
      items: computedItems,
      evaluations: normalizedEvals,
    });
  }

  let winner = computedColumns[0];
  for (const col of computedColumns) {
    if (col.totalScore > winner.totalScore) {
      winner = col;
    }
  }

  if (!winner.items.some((item) => item.unitCost !== null)) {
    throw new ComparativeChartValidationError(
      `El proveedor ganador (proveedor ${winner.position}) debe cotizar al menos 1 artículo.`,
    );
  }

  return {
    columns: computedColumns,
    awardedProviderId: winner.providerId,
    highestScore: winner.totalScore,
  };
}
