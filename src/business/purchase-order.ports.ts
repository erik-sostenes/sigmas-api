import type { PurchaseType } from './purchase-request.model';
import type {
  PricedPurchaseOrderLine,
  PurchaseOrderCapture,
  PurchaseOrderPriceSource,
  PurchaseOrderSource,
  PurchaseOrderSourceLine,
  PurchaseOrderTotals,
} from './purchase-order.model';

export interface PurchaseOrderProvider {
  id: number;
  name: string;
  rfc: string;
  address: string | null;
  phone: string | null;
  email: string | null;
}

export interface PurchaseOrderView extends PurchaseOrderTotals {
  id: string;
  purchaseRequestId: string;
  orderDate: string;
  // Número de control de RMyS: es el folio de la solicitud.
  procedureNumber: string;
  provider: PurchaseOrderProvider;
  deliveryAddress: string;
  deliveryDate: string;
  lines: PricedPurchaseOrderLine[];
  amountInWords: string;
  createdAt: Date;
}

// Lo que el diálogo necesita para generar la orden: datos precargados y qué
// se tiene que capturar según el tipo de compra.
export interface PurchaseOrderDraftView extends PurchaseOrderTotals {
  purchaseRequestId: string;
  procedureNumber: string;
  purchaseType: PurchaseType | null;
  priceSource: PurchaseOrderPriceSource;
  provider: PurchaseOrderProvider;
  deliveryAddress: string | null;
  deliveryDate: string | null;
  lines: PurchaseOrderSourceLine[];
}

export interface PurchaseOrderForRequestView {
  order: PurchaseOrderView | null;
  draft: PurchaseOrderDraftView | null;
}

// Solicitud aprobada con todo lo necesario para armar su orden.
export interface PurchaseOrderRequestData {
  purchaseRequestId: string;
  folio: string;
  status: string;
  purchaseType: PurchaseType | null;
  provider: PurchaseOrderProvider | null;
  source: PurchaseOrderSource;
}

export interface CreatePurchaseOrderInput extends PurchaseOrderCapture {
  purchaseRequestId: string;
}

export abstract class PurchaseOrderLogicI {
  abstract getForRequest(
    purchaseRequestId: string,
  ): Promise<PurchaseOrderForRequestView>;
  abstract getById(id: string): Promise<PurchaseOrderView>;
  abstract create(
    viewerId: string,
    input: CreatePurchaseOrderInput,
  ): Promise<PurchaseOrderView>;
}

export abstract class PurchaseOrderRepositoryI {
  abstract findById(id: string): Promise<PurchaseOrderView | null>;
  abstract findByRequestId(
    purchaseRequestId: string,
  ): Promise<PurchaseOrderView | null>;
  abstract findRequestData(
    purchaseRequestId: string,
  ): Promise<PurchaseOrderRequestData | null>;
  abstract findLastDeliveryAddress(): Promise<string | null>;
  abstract createWithLock(
    viewerId: string,
    input: CreatePurchaseOrderInput,
  ): Promise<string>;
}
