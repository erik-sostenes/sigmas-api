import { formatMoney } from './money';

export abstract class PurchaseRequestDomainError extends Error {
  constructor(message: string) {
    super(message);
    this.name = this.constructor.name;
  }
}

export class InvalidPurchaseRequestError extends PurchaseRequestDomainError {}

export class PurchaseRequestIsosNotFoundError extends PurchaseRequestDomainError {
  constructor(public readonly missingIsoIds: number[]) {
    super(`Las siguientes normas ISO no existen: ${missingIsoIds.join(', ')}.`);
    this.name = 'PurchaseRequestIsosNotFoundError';
  }
}

export class ComponentReferenceNotFoundError extends PurchaseRequestDomainError {
  constructor(
    public readonly field: 'component' | 'fundingSource',
    public readonly id: number,
  ) {
    super(`La referencia ${field} con id ${id} no existe.`);
    this.name = 'ComponentReferenceNotFoundError';
  }
}

export class ProductReferenceNotFoundError extends PurchaseRequestDomainError {
  constructor(
    public readonly field: 'budgetItem' | 'measurementUnit',
    public readonly id: number,
  ) {
    super(`La referencia ${field} con id ${id} no existe.`);
    this.name = 'ProductReferenceNotFoundError';
  }
}

export class PurchaseRequestAlreadyPersistedError extends Error {
  constructor() {
    super('La solicitud ya fue persistida; usa update() en su lugar.');
    this.name = 'PurchaseRequestAlreadyPersistedError';
  }
}

export class PurchaseRequesterNotFoundError extends PurchaseRequestDomainError {
  constructor(userId: string) {
    super(`El usuario solicitante ${userId} no existe.`);
  }
}

export class PurchaseRequestNotCreatedError extends PurchaseRequestDomainError {
  constructor() {
    super('No se pudo crear la solicitud de compra.');
  }
}

export class InvalidFieldError extends InvalidPurchaseRequestError {
  constructor(field: string, reason: string) {
    super(`El campo '${field}' es inválido: ${reason}`);
  }
}

export class InvalidAmountError extends InvalidPurchaseRequestError {
  constructor(field: string, reason: string) {
    super(`El monto en '${field}' es inválido: ${reason}`);
  }
}

export class FinalAmountNotAllowedOnCreateError extends PurchaseRequestDomainError {
  constructor(scope: string) {
    super(`No se permite finalAmount ≠ 0 al crear la solicitud (${scope}).`);
    this.name = 'FinalAmountNotAllowedOnCreateError';
  }
}

export class InvalidStatusTransitionError extends InvalidPurchaseRequestError {
  constructor(currentStatus: string, nextStatus: string) {
    super(
      `Transición de estatus no permitida: de '${currentStatus}' a '${nextStatus}'.`,
    );
  }
}

export class DuplicatedRequestComponentError extends PurchaseRequestDomainError {
  constructor(
    public readonly componentId: number,
    public readonly activityId: number,
    public readonly fundingSourceId: number,
  ) {
    super(
      `La actividad ${activityId} del componente ${componentId} ya tiene una fila con la fuente de financiamiento ${fundingSourceId} en esta solicitud.`,
    );
    this.name = 'DuplicatedRequestComponentError';
  }
}

export class ActivityWithoutLeaderError extends PurchaseRequestDomainError {
  constructor(public readonly activityId: number) {
    super(
      `La actividad ${activityId} no tiene un líder activo asignado; no se puede incluir en la solicitud.`,
    );
  }
}

export class ActivityNotInComponentError extends PurchaseRequestDomainError {
  constructor(
    public readonly activityId: number,
    public readonly componentId: number,
  ) {
    super(
      `La actividad ${activityId} no existe o no pertenece al componente ${componentId}.`,
    );
  }
}

export class ProductItemNotFoundError extends PurchaseRequestDomainError {
  constructor(itemId: string) {
    super(`El producto con ID '${itemId}' no existe en esta solicitud.`);
  }
}

// También cuando la fila existe pero no es del líder que decide: no se revela que existe.
export class RequestComponentNotFoundError extends PurchaseRequestDomainError {
  constructor(public readonly requestComponentId: string) {
    super(
      `La fila '${requestComponentId}' no existe en esta solicitud o no te corresponde.`,
    );
  }
}

export class LeaderRowAlreadyDecidedError extends PurchaseRequestDomainError {
  constructor(public readonly requestComponentId: string) {
    super(`La fila '${requestComponentId}' ya fue aprobada o rechazada.`);
  }
}

export class RequestNotAwaitingLeadersError extends PurchaseRequestDomainError {
  constructor(currentStatus: string) {
    super(
      `La solicitud ya no espera decisión de líderes (estatus actual: '${currentStatus}').`,
    );
  }
}

export class RejectionJustificationRequiredError extends InvalidPurchaseRequestError {
  constructor() {
    super('Todo rechazo debe incluir una justificación.');
  }
}

export class MissingRequestComponentsError extends InvalidPurchaseRequestError {
  constructor() {
    super('La solicitud debe tener al menos un componente.');
  }
}

export class MissingProductItemsError extends InvalidPurchaseRequestError {
  constructor() {
    super('La solicitud debe tener al menos un producto.');
  }
}

export class ComponentsAmountMismatchError extends InvalidPurchaseRequestError {
  constructor(sumComponents: number, totalRequest: number) {
    super(
      `La suma de los montos estimados de los componentes (${formatMoney(sumComponents)}) no coincide con el total de la solicitud (${formatMoney(totalRequest)}).`,
    );
  }
}

export class ProductsAmountMismatchError extends InvalidPurchaseRequestError {
  constructor(sumProducts: number, totalRequest: number) {
    super(
      `La suma de los importes de los productos (${formatMoney(sumProducts)}) no coincide con el total de la solicitud (${formatMoney(totalRequest)}).`,
    );
  }
}

export class PurchaseRequestNotFoundError extends PurchaseRequestDomainError {
  constructor(id: string) {
    super(`La solicitud con id '${id}' no existe.`);
  }
}

export class ComparativeChartLocksRequestError extends PurchaseRequestDomainError {
  constructor() {
    super(
      'No puedes cambiar la modalidad mientras exista un cuadro comparativo guardado. Elimínalo primero.',
    );
  }
}

export class TechnicalAnnexLocksRequestError extends PurchaseRequestDomainError {
  constructor() {
    super(
      'No puedes cambiar la modalidad mientras exista un anexo técnico guardado. Elimínalo primero.',
    );
  }
}

export class ComparativeChartRequiredError extends PurchaseRequestDomainError {
  constructor() {
    super(
      'Debes guardar el cuadro comparativo antes de enviar la solicitud a segunda revisión de Suficiencia.',
    );
  }
}

// El ganador del cuadro debe cotizar todo lo que queda en el folio y con total mayor a 0;
// si no, la orden de compra no se podría generar (CC-15, decisión 22-dic).
export class AwardedQuoteIncompleteError extends PurchaseRequestDomainError {
  constructor(missingItems: number) {
    super(
      missingItems > 0
        ? `El proveedor adjudicado no cotizó ${missingItems} artículo(s) de esta solicitud. Captura su costo en el cuadro comparativo o segmenta esos artículos a otro folio antes de enviarla a Suficiencia.`
        : 'El total del proveedor adjudicado debe ser mayor a $0.00 para enviar la solicitud a Suficiencia.',
    );
  }
}

export class PurchaseOrderRequiredError extends PurchaseRequestDomainError {
  constructor() {
    super(
      'Recursos Materiales aún no genera la orden de compra; no se puede finalizar la solicitud.',
    );
  }
}

// El documento todavía no se puede descargar en el estado actual (sección 14.1).
export class RequestDocumentNotAvailableError extends PurchaseRequestDomainError {
  constructor(message: string) {
    super(message);
  }
}

export class TechnicalAnnexRequiredError extends PurchaseRequestDomainError {
  constructor() {
    super(
      'Debes guardar el anexo técnico antes de registrar el proveedor y el monto final.',
    );
  }
}

export class InvalidPurchaseTypeForActionError extends PurchaseRequestDomainError {
  constructor(action: string, purchaseType: string | null) {
    super(
      `La acción '${action}' no aplica para el tipo de compra '${purchaseType ?? 'Sin asignar'}'.`,
    );
  }
}

// Sin modalidad la solicitud sigue en AUTORIZA_SUFICIENCIA; se segmenta ya clasificada (sección 5.3).
export class SegmentationRequiresPurchaseTypeError extends PurchaseRequestDomainError {
  constructor() {
    super(
      'Asigna primero el tipo de compra para poder segmentar la solicitud.',
    );
  }
}

export class InvalidSegmentationError extends InvalidPurchaseRequestError {
  constructor(reason: string) {
    super(`No se puede segmentar la solicitud: ${reason}`);
  }
}

export class InvalidComponentFinalAmountsError extends InvalidPurchaseRequestError {
  constructor(reason: string) {
    super(`Distribución final por actividad inválida: ${reason}`);
  }
}

export class ProviderNotFoundOrInactiveError extends PurchaseRequestDomainError {
  constructor(providerId: number) {
    super(
      `El proveedor con id ${providerId} no existe o no está activo en el catálogo.`,
    );
  }
}

export class FinalSufficiencyDataIncompleteError extends PurchaseRequestDomainError {
  constructor() {
    super(
      'No se puede aprobar la segunda validación: la solicitud debe contar con un proveedor adjudicado y un monto final mayor a $0.00.',
    );
  }
}
