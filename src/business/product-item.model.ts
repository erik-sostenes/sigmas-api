import type { PurchaseRequestID } from './purchase-request.model';
import {
  InvalidFieldError,
  InvalidAmountError,
  InvalidPurchaseRequestError,
  FinalAmountNotAllowedOnCreateError,
} from './purchase-request.errors';
import {
  formatMoney,
  MAX_MONEY_AMOUNT,
  MAX_UNIT_PRICE,
  MONEY_DECIMALS,
  MONEY_UNITS_PER_PESO,
} from './money';

export type ProductItemID = string;

export const PRODUCT_DESCRIPTION_MAX_LENGTH = 5000;
export const MAX_PRODUCT_QUANTITY = 99999.99;
export const QUANTITY_DECIMALS = 2;

// Multiplicar en enteros mantiene exactos los medios pasos, incluso en el
// límite de DECIMAL(14,4). Los dos factores son positivos.
function calculateEstimatedAmount(quantity: number, unitPrice: number): number {
  const scale = 10 ** QUANTITY_DECIMALS;
  const units =
    BigInt(Math.round(quantity * scale)) *
    BigInt(Math.round(unitPrice * MONEY_UNITS_PER_PESO));
  const rounded = (units + BigInt(scale / 2)) / BigInt(scale);
  return Number(rounded) / MONEY_UNITS_PER_PESO;
}

export type ProductItemProps = {
  id?: ProductItemID;
  purchaseRequestId?: PurchaseRequestID;
  budgetItemId: number;
  measurementUnitId: number;
  quantity: number;
  description: string;
  estimatedUnitPrice: number;
  estimatedAmount: number;
  finalAmount?: number;
};

export type CreateProductItemProps = Omit<
  ProductItemProps,
  'id' | 'finalAmount'
> & {
  finalAmount?: number;
};

const assertPositiveInt = (value: number, field: string): void => {
  if (!Number.isInteger(value) || value <= 0) {
    throw new InvalidFieldError(field, 'debe ser un entero mayor a 0');
  }
};

const assertPositiveNumber = (value: number, field: string): void => {
  if (!Number.isFinite(value) || value <= 0) {
    throw new InvalidAmountError(field, 'debe ser mayor a 0');
  }
};

const assertNonNegative = (value: number, field: string): void => {
  if (!Number.isFinite(value) || value < 0) {
    throw new InvalidAmountError(field, 'debe ser un número mayor o igual a 0');
  }
};

const assertNonEmpty = (value: string, field: string): void => {
  if (!value || !value.trim()) {
    throw new InvalidFieldError(field, 'no puede estar vacío');
  }
};

export class ProductItem {
  readonly id?: ProductItemID;
  readonly purchaseRequestId?: PurchaseRequestID;
  readonly budgetItemId: number;
  readonly measurementUnitId: number;
  readonly quantity: number;
  readonly description: string;
  readonly estimatedUnitPrice: number;
  readonly estimatedAmount: number;
  private _finalAmount: number;

  private constructor(props: ProductItemProps) {
    this.id = props.id;
    this.purchaseRequestId = props.purchaseRequestId;
    this.budgetItemId = props.budgetItemId;
    this.measurementUnitId = props.measurementUnitId;
    this.quantity = props.quantity;
    this.description = props.description;
    this.estimatedUnitPrice = props.estimatedUnitPrice;
    this.estimatedAmount = props.estimatedAmount;
    this._finalAmount = props.finalAmount ?? 0;
  }

  static create(props: CreateProductItemProps): ProductItem {
    assertPositiveInt(props.budgetItemId, 'budgetItemId');
    assertPositiveInt(props.measurementUnitId, 'measurementUnitId');
    assertPositiveNumber(props.quantity, 'quantity');
    if (props.quantity > MAX_PRODUCT_QUANTITY) {
      throw new InvalidAmountError(
        'quantity',
        'no puede ser mayor a 99,999.99',
      );
    }
    assertNonEmpty(props.description, 'description');
    assertPositiveNumber(props.estimatedUnitPrice, 'estimatedUnitPrice');
    if (props.estimatedUnitPrice > MAX_UNIT_PRICE) {
      throw new InvalidAmountError(
        'estimatedUnitPrice',
        `no puede ser mayor a ${formatMoney(MAX_UNIT_PRICE)}`,
      );
    }
    if (
      Number(props.quantity.toFixed(QUANTITY_DECIMALS)) !== props.quantity ||
      Number(props.estimatedUnitPrice.toFixed(MONEY_DECIMALS)) !==
        props.estimatedUnitPrice
    ) {
      throw new InvalidPurchaseRequestError(
        `La cantidad admite hasta ${QUANTITY_DECIMALS} decimales y el precio unitario hasta ${MONEY_DECIMALS}.`,
      );
    }
    const amount = calculateEstimatedAmount(
      props.quantity,
      props.estimatedUnitPrice,
    );
    if (amount <= 0) {
      throw new InvalidAmountError(
        'estimatedAmount',
        `el importe del producto debe ser mayor a 0 al redondear a ${MONEY_DECIMALS} decimales`,
      );
    }
    if (amount > MAX_MONEY_AMOUNT) {
      throw new InvalidAmountError(
        'estimatedAmount',
        `no puede ser mayor a ${formatMoney(MAX_MONEY_AMOUNT)}`,
      );
    }

    if (props.estimatedAmount !== amount) {
      throw new InvalidAmountError(
        'estimatedAmount',
        `el importe debe coincidir con la cantidad por el precio unitario estimado (${formatMoney(amount)})`,
      );
    }

    if ((props.finalAmount ?? 0) !== 0) {
      throw new FinalAmountNotAllowedOnCreateError('product item');
    }

    return new ProductItem({ ...props, finalAmount: 0 });
  }

  static rehydrate(props: ProductItemProps): ProductItem {
    return new ProductItem({
      ...props,
      finalAmount: props.finalAmount ?? 0,
    });
  }

  get finalAmount(): number {
    return this._finalAmount;
  }

  updateFinalAmount(newAmount: number): void {
    assertNonNegative(newAmount, 'finalAmount');
    if (newAmount > MAX_MONEY_AMOUNT) {
      throw new InvalidAmountError(
        'finalAmount',
        `no puede ser mayor a ${formatMoney(MAX_MONEY_AMOUNT)}`,
      );
    }
    this._finalAmount = newAmount;
  }
}
