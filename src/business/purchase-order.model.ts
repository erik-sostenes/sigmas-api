import type { RequestStatus } from './purchase-request.model';
import {
  calculateLineAmount,
  formatMoney,
  roundMoney,
  sumMoney,
} from './money';
import {
  PurchaseOrderRequestInvalidError,
  PurchaseOrderValidationError,
} from './purchase-order.errors';
import type {
  PurchaseOrderProvider,
  PurchaseOrderRequestData,
} from './purchase-order.ports';

// La Orden de compra se genera cuando Servicios Administrativos la autoriza.
const PURCHASE_ORDER_REQUEST_STATUS: RequestStatus = 'AUTORIZA_ORDEN_COMPRA';
export const DELIVERY_ADDRESS_MAX_LENGTH = 500;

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

// El precio unitario sale de la cotización del proveedor adjudicado en el
// Cuadro Comparativo; es null si ese proveedor no cotizó el renglón.
export interface PurchaseOrderSourceLine extends PurchaseOrderLine {
  unitPrice: number | null;
  approvedAmount: number;
}

// Datos de la solicitud aprobada con los que se arma la orden.
export interface PurchaseOrderSource {
  deliveryDate: string | null;
  lines: PurchaseOrderSourceLine[];
  // Montos finales guardados en la solicitud.
  totals: PurchaseOrderTotals;
}

export interface PurchaseOrderCapture {
  deliveryAddress: string;
  deliveryDate?: string | null;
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

function priceLines(source: PurchaseOrderSource): PricedPurchaseOrderLine[] {
  return source.lines.map(({ unitPrice, approvedAmount, ...line }) => {
    if (unitPrice === null) {
      throw new PurchaseOrderValidationError(
        `Falta el precio unitario del renglón ${line.position + 1}.`,
      );
    }
    // Conservar una cotización anterior solo si reproduce su redondeo exacto.
    if (
      approvedAmount !== calculateLineAmount(line.quantity, unitPrice) &&
      approvedAmount !== roundMoney(line.quantity * unitPrice)
    ) {
      throw new PurchaseOrderValidationError(
        `El importe aprobado del renglón ${line.position + 1} no coincide con la cotización.`,
      );
    }
    return { ...line, unitPrice, amount: approvedAmount };
  });
}

// Arma la orden con los precios del Cuadro Comparativo y valida que cuadre
// con el subtotal que Suficiencia aprobó.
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

  const lines = priceLines(source);
  const subtotal = sumMoney(lines.map((line) => line.amount));
  if (subtotal !== source.totals.subtotal) {
    throw new PurchaseOrderValidationError(
      `Los importes suman ${formatMoney(subtotal)} y el subtotal aprobado es ${formatMoney(source.totals.subtotal)}.`,
    );
  }
  return { deliveryAddress, deliveryDate, lines, totals: source.totals };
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
