import type { PurchaseOrderView } from './purchase-order.ports';
import type { PurchaseRequestView } from './purchase-request.ports';

// Datos del reverso de la solicitud (página 2), ya listos para mostrarse. Los
// usan el Excel y la vista previa, así ambos muestran lo mismo. El importe neto
// es el total de la orden y los datos bancarios, del proveedor adjudicado
// (sección 14.1).
export interface RequestReverseForm {
  folio: string;
  // Campo 28.
  providerName: string;
  netAmount: number;
  amountInWords: string;
  bank: string;
  clabe: string;
  email: string;
  // Campo 30, en 'YYYY-MM-DD' como la orden.
  orderDate: string;
  deliveryDate: string;
}

export function buildRequestReverseForm(
  request: PurchaseRequestView,
  order: PurchaseOrderView,
): RequestReverseForm {
  const provider = request.awardedProvider;
  return {
    folio: request.folio,
    providerName: order.provider.name,
    netAmount: order.total,
    amountInWords: order.amountInWords,
    bank: provider?.bank ?? '',
    clabe: provider?.clabe ?? '',
    email: provider?.email ?? '',
    orderDate: order.orderDate,
    deliveryDate: order.deliveryDate,
  };
}
