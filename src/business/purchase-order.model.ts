import type { PurchaseType, RequestStatus } from './purchase-request.model';
import { formatMoney, MAX_UNIT_PRICE, roundMoney } from './money';
import {
  PurchaseOrderRequestInvalidError,
  PurchaseOrderValidationError,
} from './purchase-order.errors';
import type {
  PurchaseOrderProvider,
  PurchaseOrderRequestData,
} from './purchase-order.ports';

// La Orden de compra se genera cuando Servicios Administrativos la autoriza.
export const PURCHASE_ORDER_REQUEST_STATUS: RequestStatus =
  'AUTORIZA_ORDEN_COMPRA';
export const DELIVERY_ADDRESS_MAX_LENGTH = 500;

// De dónde sale el precio unitario de cada renglón:
// - COMPARATIVE_CHART: cotización del proveedor adjudicado (no se edita).
// - TECHNICAL_ANNEX: P.U. del Anexo; se puede corregir si no cuadra con el subtotal.
// - CAPTURED: Compra de mostrador; RMyS captura precios, IVA y retenciones.
export type PurchaseOrderPriceSource =
  'COMPARATIVE_CHART' | 'TECHNICAL_ANNEX' | 'CAPTURED';

export interface PurchaseOrderTotals {
  subtotal: number;
  iva: number;
  retentionIva: number;
  retentionIsr: number;
  total: number;
}

export interface PurchaseOrderLine {
  productItemId: string;
  position: number;
  budgetItemCode: string;
  description: string;
  measurementUnitName: string;
  quantity: number;
}

export interface PurchaseOrderSourceLine extends PurchaseOrderLine {
  suggestedUnitPrice: number | null;
}

// Datos de la solicitud aprobada con los que se arma la orden.
export interface PurchaseOrderSource {
  priceSource: PurchaseOrderPriceSource;
  deliveryDate: string | null;
  lines: PurchaseOrderSourceLine[];
  // Montos finales guardados en la solicitud.
  totals: PurchaseOrderTotals;
}

export interface PurchaseOrderCapture {
  deliveryAddress: string;
  deliveryDate?: string | null;
  unitPrices?: { productItemId: string; unitPrice: number }[];
  iva?: number;
  retentionIva?: number;
  retentionIsr?: number;
}

export interface PricedPurchaseOrderLine extends PurchaseOrderLine {
  unitPrice: number;
  amount: number;
}

export interface ComputedPurchaseOrder {
  deliveryAddress: string;
  deliveryDate: string;
  lines: PricedPurchaseOrderLine[];
  totals: PurchaseOrderTotals;
}

export function resolvePriceSource(
  hasComparativeChart: boolean,
  purchaseType: PurchaseType | null,
): PurchaseOrderPriceSource {
  if (hasComparativeChart) return 'COMPARATIVE_CHART';
  return purchaseType === 'COMPRA_MOSTRADOR' ? 'CAPTURED' : 'TECHNICAL_ANNEX';
}

function assertAmount(value: number | undefined, label: string): number {
  if (value === undefined || !Number.isFinite(value) || value < 0) {
    throw new PurchaseOrderValidationError(
      `${label} debe ser un importe mayor o igual a 0.`,
    );
  }
  return roundMoney(value);
}

function priceLines(
  source: PurchaseOrderSource,
  capture: PurchaseOrderCapture,
): PricedPurchaseOrderLine[] {
  const captured = new Map(
    (capture.unitPrices ?? []).map((p) => [p.productItemId, p.unitPrice]),
  );
  return source.lines.map(({ suggestedUnitPrice, ...line }) => {
    const unitPrice =
      source.priceSource === 'COMPARATIVE_CHART'
        ? suggestedUnitPrice
        : (captured.get(line.productItemId) ?? suggestedUnitPrice);
    if (unitPrice === null) {
      throw new PurchaseOrderValidationError(
        `Falta el precio unitario del renglón ${line.position + 1}.`,
      );
    }
    const rounded = assertAmount(
      unitPrice,
      `El precio unitario del renglón ${line.position + 1}`,
    );
    if (rounded > MAX_UNIT_PRICE) {
      throw new PurchaseOrderValidationError(
        `El precio unitario del renglón ${line.position + 1} no puede ser mayor a ${formatMoney(MAX_UNIT_PRICE)}.`,
      );
    }
    return {
      ...line,
      unitPrice: rounded,
      amount: roundMoney(line.quantity * rounded),
    };
  });
}

// Arma la orden con lo que RMyS capturó y valida que cuadre con los montos
// que Suficiencia aprobó.
export function computePurchaseOrder(
  source: PurchaseOrderSource,
  capture: PurchaseOrderCapture,
): ComputedPurchaseOrder {
  const deliveryAddress = capture.deliveryAddress.trim();
  if (
    !deliveryAddress ||
    deliveryAddress.length > DELIVERY_ADDRESS_MAX_LENGTH
  ) {
    throw new PurchaseOrderValidationError(
      `El domicilio de entrega es obligatorio y admite hasta ${DELIVERY_ADDRESS_MAX_LENGTH} caracteres.`,
    );
  }
  const deliveryDate = capture.deliveryDate ?? source.deliveryDate;
  if (!deliveryDate) {
    throw new PurchaseOrderValidationError(
      'La fecha de entrega es obligatoria.',
    );
  }

  const lines = priceLines(source, capture);
  const subtotal = roundMoney(lines.reduce((sum, l) => sum + l.amount, 0));

  if (source.priceSource !== 'CAPTURED') {
    if (subtotal !== source.totals.subtotal) {
      throw new PurchaseOrderValidationError(
        `Los importes suman ${formatMoney(subtotal)} y el subtotal aprobado es ${formatMoney(source.totals.subtotal)}.`,
      );
    }
    return { deliveryAddress, deliveryDate, lines, totals: source.totals };
  }

  const iva = assertAmount(capture.iva, 'El IVA');
  const retentionIva = assertAmount(
    capture.retentionIva ?? 0,
    'La retención de IVA',
  );
  const retentionIsr = assertAmount(
    capture.retentionIsr ?? 0,
    'La retención de ISR',
  );
  const total = roundMoney(subtotal + iva - retentionIva - retentionIsr);
  if (total !== source.totals.total) {
    throw new PurchaseOrderValidationError(
      `La orden suma ${formatMoney(total)} y el total aprobado es ${formatMoney(source.totals.total)}.`,
    );
  }
  return {
    deliveryAddress,
    deliveryDate,
    lines,
    totals: { subtotal, iva, retentionIva, retentionIsr, total },
  };
}

type OrderableRequest = PurchaseOrderRequestData & {
  provider: PurchaseOrderProvider;
};

// Valida que la solicitud exista, esté aprobada y tenga proveedor adjudicado.
export function assertOrderable(
  data: PurchaseOrderRequestData | null,
  purchaseRequestId: string,
): asserts data is OrderableRequest {
  if (!data) {
    throw new PurchaseOrderRequestInvalidError(
      `La solicitud '${purchaseRequestId}' no existe.`,
    );
  }
  if (data.status !== PURCHASE_ORDER_REQUEST_STATUS) {
    throw new PurchaseOrderRequestInvalidError(
      'La orden de compra se genera cuando Servicios Administrativos la autoriza.',
    );
  }
  if (!data.provider) {
    throw new PurchaseOrderRequestInvalidError(
      'La solicitud no tiene proveedor adjudicado.',
    );
  }
}
