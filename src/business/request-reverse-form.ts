import { amountInWords } from './amount-in-words';
import type { PurchaseOrderView } from './purchase-order.ports';
import type { PurchaseRequestView } from './purchase-request.ports';

// Datos del reverso de la solicitud (página 2), ya listos para mostrarse. Los
// usan el Excel y la vista previa, así ambos muestran lo mismo. El importe neto
// es el total de la orden y los datos bancarios, del proveedor adjudicado
// (sección 14.1). Sin orden (Mostrador, Invitación y Licitación), el importe es
// el total final registrado y las fechas van en blanco (IL-05).
export interface RequestReverseForm {
  folio: string;
  // Campo 28.
  providerName: string;
  netAmount: number;
  amountInWords: string;
  bank: string;
  clabe: string;
  email: string;
  // Campo 30, en 'YYYY-MM-DD' como la orden; null cuando no hay orden.
  orderDate: string | null;
  deliveryDate: string | null;
}

export function buildRequestReverseForm(
  request: PurchaseRequestView,
  order: PurchaseOrderView | null,
): RequestReverseForm {
  const provider = request.awardedProvider;
  const netAmount = order?.total ?? request.totalAmountFinal;
  return {
    folio: request.folio,
    providerName: order?.provider.name ?? provider?.name ?? '',
    netAmount,
    amountInWords: order?.amountInWords ?? amountInWords(netAmount),
    bank: provider?.bank ?? '',
    clabe: provider?.clabe ?? '',
    email: provider?.email ?? '',
    orderDate: order?.orderDate ?? null,
    deliveryDate: order?.deliveryDate ?? null,
  };
}
