/** Error base de dominio para el módulo de Orden de compra. */
export abstract class PurchaseOrderDomainError extends Error {
  constructor(message: string) {
    super(message);
    this.name = this.constructor.name;
  }
}

export class PurchaseOrderNotFoundError extends PurchaseOrderDomainError {
  constructor(id: string) {
    super(`La orden de compra '${id}' no existe.`);
  }
}

export class PurchaseOrderAlreadyExistsError extends PurchaseOrderDomainError {
  constructor() {
    super('Esta solicitud ya tiene una orden de compra generada.');
  }
}

/** La solicitud no existe o todavía no admite orden de compra. */
export class PurchaseOrderRequestInvalidError extends PurchaseOrderDomainError {
  constructor(message: string) {
    super(message);
  }
}

export class PurchaseOrderValidationError extends PurchaseOrderDomainError {
  constructor(message: string) {
    super(message);
  }
}
