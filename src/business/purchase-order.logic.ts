import { Injectable } from '@nestjs/common';
import {
  PurchaseOrderNotFoundError,
  PurchaseOrderRequestInvalidError,
} from './purchase-order.errors';
import { PURCHASE_ORDER_REQUEST_STATUS } from './purchase-order.model';
import {
  PurchaseOrderLogicI,
  PurchaseOrderRepositoryI,
  type CreatePurchaseOrderInput,
  type PurchaseOrderForRequestView,
  type PurchaseOrderProvider,
  type PurchaseOrderRequestData,
  type PurchaseOrderView,
} from './purchase-order.ports';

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
      'La orden de compra se genera cuando Suficiencia aprueba la segunda validación.',
    );
  }
  if (!data.provider) {
    throw new PurchaseOrderRequestInvalidError(
      'La solicitud no tiene proveedor adjudicado.',
    );
  }
}

@Injectable()
export class PurchaseOrderLogic implements PurchaseOrderLogicI {
  constructor(
    private readonly purchaseOrderRepository: PurchaseOrderRepositoryI,
  ) {}

  async getForRequest(
    purchaseRequestId: string,
  ): Promise<PurchaseOrderForRequestView> {
    const order =
      await this.purchaseOrderRepository.findByRequestId(purchaseRequestId);
    if (order) return { order, draft: null };

    const data =
      await this.purchaseOrderRepository.findRequestData(purchaseRequestId);
    assertOrderable(data, purchaseRequestId);
    const { source } = data;
    return {
      order: null,
      draft: {
        purchaseRequestId,
        procedureNumber: data.folio,
        purchaseType: data.purchaseType,
        priceSource: source.priceSource,
        provider: data.provider,
        deliveryAddress:
          await this.purchaseOrderRepository.findLastDeliveryAddress(),
        deliveryDate: source.deliveryDate,
        lines: source.lines,
        ...source.totals,
      },
    };
  }

  async getById(id: string): Promise<PurchaseOrderView> {
    const order = await this.purchaseOrderRepository.findById(id);
    if (!order) throw new PurchaseOrderNotFoundError(id);
    return order;
  }

  async create(
    viewerId: string,
    input: CreatePurchaseOrderInput,
  ): Promise<PurchaseOrderView> {
    const id = await this.purchaseOrderRepository.createWithLock(
      viewerId,
      input,
    );
    return await this.getById(id);
  }
}
