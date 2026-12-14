import { Injectable } from '@nestjs/common';
import { PurchaseOrderNotFoundError } from './purchase-order.errors';
import { assertOrderable } from './purchase-order.model';
import {
  PurchaseOrderLogicI,
  PurchaseOrderRepositoryI,
  type CreatePurchaseOrderInput,
  type PurchaseOrderForRequestView,
  type PurchaseOrderView,
} from './purchase-order.ports';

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
