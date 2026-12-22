import { ProductItem } from './product-item.model';
import {
  RequestComponent,
  type ComponentLeaderStatus,
} from './request-component.model';
import {
  InvalidFieldError,
  InvalidAmountError,
  InvalidPurchaseRequestError,
  InvalidPurchaseTypeForActionError,
  InvalidStatusTransitionError,
  ProductItemNotFoundError,
  RequestComponentNotFoundError,
  MissingRequestComponentsError,
  MissingProductItemsError,
  ComponentsAmountMismatchError,
  ProductsAmountMismatchError,
  RequestNotAwaitingLeadersError,
  RejectionJustificationRequiredError,
  FinalSufficiencyDataIncompleteError,
  PurchaseOrderRequiredError,
} from './purchase-request.errors';
import { formatMoney, MAX_MONEY_AMOUNT, roundMoney } from './money';

export type PurchaseRequestID = string;

// Estados y transiciones: docs/BUSINESS_RULES.md (sección 5)
export const REQUEST_STATUSES = [
  'SOLICITADO',
  'APRUEBA_LIDER',
  'RECHAZA_LIDER',
  'AUTORIZA_SUFICIENCIA',
  'RECHAZA_SUFICIENCIA',
  'EN_REVISION_RECURSOS',
  'RECHAZA_RECURSOS',
  'PENDIENTE_APROBACION_SUFICIENCIA',
  'APRUEBA_SUFICIENCIA',
  'AUTORIZA_ORDEN_COMPRA',
  'RECHAZA_SUFICIENCIA_FINAL',
  'FINALIZADA',
] as const;
export type RequestStatus = (typeof REQUEST_STATUSES)[number];

export const EDITABLE_REJECTION_STATUSES: readonly RequestStatus[] = [
  'RECHAZA_LIDER',
  'RECHAZA_SUFICIENCIA',
  'RECHAZA_RECURSOS',
  'RECHAZA_SUFICIENCIA_FINAL',
];

// Rechazos de Recursos Materiales o de Suficiencia final: descartan el estudio de mercado.
export const STUDY_CLEARING_REJECTION_STATUSES: readonly RequestStatus[] = [
  'RECHAZA_RECURSOS',
  'RECHAZA_SUFICIENCIA_FINAL',
];

export const PURCHASE_TYPES = [
  'COMPRA_MOSTRADOR',
  'COMPRA_ADJ_DIRECTA',
  'COMPRA_LICITACION',
  'COMPRA_INVITACION',
] as const;
export type PurchaseType = (typeof PURCHASE_TYPES)[number];

// Modalidades sin segunda revisión de Suficiencia ni orden de compra: Recursos
// Materiales registra el proveedor y el monto final y pasan a Servicios
// Administrativos (APRUEBA_SUFICIENCIA) para su finalización (sección 11.5).
export const FINAL_REGISTRATION_PURCHASE_TYPES: readonly PurchaseType[] = [
  'COMPRA_MOSTRADOR',
  'COMPRA_INVITACION',
  'COMPRA_LICITACION',
];

export function usesFinalRegistration(
  purchaseType: PurchaseType | null,
): boolean {
  return (
    purchaseType !== null &&
    FINAL_REGISTRATION_PURCHASE_TYPES.includes(purchaseType)
  );
}

export type PurchaseRequestProps = {
  id?: PurchaseRequestID;
  parentRequestId?: string | null;
  requestNumber?: number;
  segmentNumber?: number;
  folio?: string;
  requestedBy: string;
  status?: RequestStatus;
  purchaseType?: PurchaseType;
  awardedProviderId?: number | null;
  isoIds: number[];
  justification: string;
  totalAmountEstimated?: number;
  finalSubtotal?: number;
  finalIva?: number;
  finalRetentionIva?: number;
  finalRetentionIsr?: number;
  totalAmountFinal?: number;
  requestComponents?: RequestComponent[];
  productItems?: ProductItem[];
  createdAt?: Date;
  updatedAt?: Date;
};

export type CreatePurchaseRequestProps = Omit<
  PurchaseRequestProps,
  | 'id'
  | 'parentRequestId'
  | 'requestNumber'
  | 'segmentNumber'
  | 'folio'
  | 'status'
  | 'purchaseType'
  | 'awardedProviderId'
  | 'totalAmountEstimated'
  | 'finalSubtotal'
  | 'finalIva'
  | 'finalRetentionIva'
  | 'finalRetentionIsr'
  | 'totalAmountFinal'
  | 'createdAt'
  | 'updatedAt'
>;

const ALLOWED_STATUS_TRANSITIONS: Record<
  RequestStatus,
  readonly RequestStatus[]
> = {
  SOLICITADO: ['APRUEBA_LIDER', 'RECHAZA_LIDER'],
  APRUEBA_LIDER: ['AUTORIZA_SUFICIENCIA', 'RECHAZA_SUFICIENCIA'],
  AUTORIZA_SUFICIENCIA: ['EN_REVISION_RECURSOS', 'RECHAZA_RECURSOS'],
  EN_REVISION_RECURSOS: [
    'PENDIENTE_APROBACION_SUFICIENCIA',
    'APRUEBA_SUFICIENCIA',
    'RECHAZA_RECURSOS',
  ],
  PENDIENTE_APROBACION_SUFICIENCIA: [
    'APRUEBA_SUFICIENCIA',
    'RECHAZA_SUFICIENCIA_FINAL',
  ],
  APRUEBA_SUFICIENCIA: ['AUTORIZA_ORDEN_COMPRA', 'FINALIZADA'],
  AUTORIZA_ORDEN_COMPRA: ['FINALIZADA'],
  RECHAZA_LIDER: ['SOLICITADO'],
  RECHAZA_SUFICIENCIA: ['SOLICITADO'],
  RECHAZA_RECURSOS: ['SOLICITADO'],
  RECHAZA_SUFICIENCIA_FINAL: ['SOLICITADO'],
  FINALIZADA: [],
};

const assertJustification = (justification?: string): void => {
  if (!justification || !justification.trim()) {
    throw new RejectionJustificationRequiredError();
  }
};

const assertNonEmpty = (value: string, field: string): void => {
  if (!value || !value.trim()) {
    throw new InvalidFieldError(field, 'es obligatorio');
  }
};

const assertNonNegative = (value: number, field: string): void => {
  if (!Number.isFinite(value) || value < 0) {
    throw new InvalidAmountError(field, 'debe ser un número mayor o igual a 0');
  }
};

function assertValidStatus(value: string): asserts value is RequestStatus {
  if (!(REQUEST_STATUSES as readonly string[]).includes(value)) {
    throw new InvalidFieldError('status', `valor desconocido '${value}'`);
  }
}

function assertValidPurchaseType(value: string): asserts value is PurchaseType {
  if (!(PURCHASE_TYPES as readonly string[]).includes(value)) {
    throw new InvalidFieldError('purchaseType', `valor desconocido '${value}'`);
  }
}

const assertValidIsoIds = (isoIds: number[]): number[] => {
  if (!Array.isArray(isoIds) || isoIds.length === 0) {
    throw new InvalidFieldError(
      'isoIds',
      'debe incluir al menos una norma ISO',
    );
  }
  const normalized = isoIds.map(Number);
  if (normalized.some((id) => !Number.isInteger(id) || id <= 0)) {
    throw new InvalidFieldError(
      'isoIds',
      'cada ID de ISO debe ser un entero positivo',
    );
  }
  if (new Set(normalized).size !== normalized.length) {
    throw new InvalidFieldError(
      'isoIds',
      'no se permiten normas ISO duplicadas',
    );
  }
  return normalized;
};

export class PurchaseRequest {
  readonly id?: PurchaseRequestID;
  readonly parentRequestId: string | null;
  readonly requestNumber?: number;
  readonly segmentNumber: number;
  readonly folio?: string;
  readonly requestedBy: string;
  readonly isoIds: number[];
  readonly justification: string;
  readonly createdAt?: Date;
  readonly updatedAt?: Date;

  private _purchaseType: PurchaseType | null;
  private _status: RequestStatus;
  private _awardedProviderId: number | null;
  private _totalAmountEstimated: number;
  private _finalSubtotal: number;
  private _finalIva: number;
  private _finalRetentionIva: number;
  private _finalRetentionIsr: number;
  private _totalAmountFinal: number;

  private readonly _requestComponents: RequestComponent[];
  private readonly _productItems: ProductItem[];

  private constructor(props: PurchaseRequestProps) {
    this.id = props.id;
    this.parentRequestId = props.parentRequestId ?? null;
    this.requestNumber = props.requestNumber;
    this.segmentNumber = props.segmentNumber ?? 0;
    this.folio = props.folio;
    this.requestedBy = props.requestedBy;
    this.isoIds = [...(props.isoIds ?? [])];
    this.justification = props.justification;
    this._status = props.status ?? 'SOLICITADO';
    this._purchaseType = props.purchaseType ?? null;
    this._awardedProviderId = props.awardedProviderId ?? null;
    this._totalAmountEstimated = props.totalAmountEstimated ?? 0;
    this._finalSubtotal = props.finalSubtotal ?? 0;
    this._finalIva = props.finalIva ?? 0;
    this._finalRetentionIva = props.finalRetentionIva ?? 0;
    this._finalRetentionIsr = props.finalRetentionIsr ?? 0;
    this._totalAmountFinal = props.totalAmountFinal ?? 0;
    this._requestComponents = [...(props.requestComponents ?? [])];
    this._productItems = [...(props.productItems ?? [])];
    this.createdAt = props.createdAt;
    this.updatedAt = props.updatedAt;
  }

  static create(props: CreatePurchaseRequestProps): PurchaseRequest {
    assertNonEmpty(props.requestedBy, 'requestedBy');
    assertNonEmpty(props.justification, 'justification');
    const validIsoIds = assertValidIsoIds(props.isoIds);

    // 1. Validaciones de existencia (Al menos 1 de cada uno)
    if (!props.requestComponents || props.requestComponents.length === 0) {
      throw new MissingRequestComponentsError();
    }
    if (!props.productItems || props.productItems.length === 0) {
      throw new MissingProductItemsError();
    }

    const request = new PurchaseRequest({
      requestedBy: props.requestedBy,
      justification: props.justification,
      isoIds: validIsoIds,
      status: 'SOLICITADO',
      purchaseType: undefined,
      totalAmountEstimated: 0,
      totalAmountFinal: 0,
    });

    for (const component of props.requestComponents) {
      request.addRequestComponent(component);
    }
    for (const item of props.productItems) {
      request.addProductItem(item); // Esto recalcula el _totalAmountEstimated
    }

    // 2. Validación de Consistencia (El triángulo de montos)
    request.validateEstimatedAmounts();

    return request;
  }

  static rehydrate(props: PurchaseRequestProps): PurchaseRequest {
    assertNonEmpty(props.requestedBy, 'requestedBy');
    assertNonEmpty(props.justification, 'justification');
    if (props.purchaseType) assertValidPurchaseType(props.purchaseType);
    assertValidStatus(props.status ?? 'SOLICITADO');
    assertNonNegative(props.totalAmountEstimated ?? 0, 'totalAmountEstimated');
    assertNonNegative(props.totalAmountFinal ?? 0, 'totalAmountFinal');

    return new PurchaseRequest({
      ...props,
      status: props.status ?? 'SOLICITADO',
    });
  }

  get status(): RequestStatus {
    return this._status;
  }
  get totalAmountEstimated(): number {
    return this._totalAmountEstimated;
  }
  get totalAmountFinal(): number {
    return this._totalAmountFinal;
  }
  get requestComponents(): readonly RequestComponent[] {
    return this._requestComponents;
  }
  get productItems(): readonly ProductItem[] {
    return this._productItems;
  }
  get purchaseType(): PurchaseType | null {
    return this._purchaseType;
  }
  get awardedProviderId(): number | null {
    return this._awardedProviderId;
  }
  get finalSubtotal(): number {
    return this._finalSubtotal;
  }
  get finalIva(): number {
    return this._finalIva;
  }
  get finalRetentionIva(): number {
    return this._finalRetentionIva;
  }
  get finalRetentionIsr(): number {
    return this._finalRetentionIsr;
  }

  // Las filas repetidas (componente + actividad + fuente) las rechaza el UNIQUE de la BD.
  addRequestComponent(component: RequestComponent): void {
    if (this.id) {
      throw new InvalidFieldError(
        'requestComponents',
        'no se pueden agregar componentes a una solicitud ya guardada',
      );
    }

    this._requestComponents.push(component);
  }

  addProductItem(item: ProductItem): void {
    if (this.id)
      throw new InvalidFieldError(
        'productItems',
        'no se pueden agregar productos a una solicitud ya guardada',
      );

    if (
      this.id &&
      item.purchaseRequestId &&
      item.purchaseRequestId !== this.id
    ) {
      throw new InvalidFieldError(
        'purchaseRequestId',
        'el producto pertenece a otra solicitud',
      );
    }

    this._productItems.push(item);
    this.recalculateTotals();
  }

  updateProductItemFinalAmount(itemId: string, newAmount: number): void {
    const item = this._productItems.find((p) => p.id === itemId);
    if (!item) {
      throw new ProductItemNotFoundError(itemId);
    }
    item.updateFinalAmount(newAmount);
    this.recalculateTotals();
  }

  updateRequestComponentFinalAmount(
    requestComponentId: string,
    newAmount: number,
  ): void {
    const component = this._requestComponents.find(
      (c) => c.id === requestComponentId,
    );

    if (!component) {
      throw new RequestComponentNotFoundError(requestComponentId);
    }

    component.updateFinalAmount(newAmount);
  }

  // ==========================================
  // MÉTODOS DE FLUJO DE NEGOCIO
  // ==========================================

  // El líder decide una de sus filas. Si alguna fila queda rechazada la solicitud
  // pasa a RECHAZA_LIDER; cuando todas están aprobadas, a APRUEBA_LIDER.
  decideAsLeader(
    requestComponentId: string,
    leaderId: string,
    decision: Exclude<ComponentLeaderStatus, 'PENDIENTE'>,
    justification?: string,
  ): void {
    // Primero la fila: a quien no es su líder no se le revela el estado de la solicitud.
    const row = this._requestComponents.find(
      (c) => c.id === requestComponentId && c.leaderId === leaderId,
    );
    if (!row) {
      throw new RequestComponentNotFoundError(requestComponentId);
    }

    if (this._status !== 'SOLICITADO') {
      throw new RequestNotAwaitingLeadersError(this._status);
    }

    if (decision === 'RECHAZADO') assertJustification(justification);

    row.decide(decision);
    this.syncStatusFromLeaderDecisions();
  }

  authorizeBySufficiency(): void {
    this.changeStatus('AUTORIZA_SUFICIENCIA');
  }
  rejectBySufficiency(justification?: string): void {
    assertJustification(justification);
    this.changeStatus('RECHAZA_SUFICIENCIA');
  }
  assignPurchaseType(purchaseType: PurchaseType): boolean {
    assertValidPurchaseType(purchaseType);
    if (this._status === 'AUTORIZA_SUFICIENCIA') {
      this._purchaseType = purchaseType;
      this.changeStatus('EN_REVISION_RECURSOS');
      return true;
    }
    if (this._status === 'EN_REVISION_RECURSOS') {
      this._purchaseType = purchaseType;
      return false;
    }
    throw new InvalidStatusTransitionError(
      this._status,
      'EN_REVISION_RECURSOS',
    );
  }
  applyFinalRegistrationAward(
    providerId: number,
    finalSubtotal: number,
    finalIva: number,
  ): void {
    if (this._status !== 'EN_REVISION_RECURSOS') {
      throw new InvalidStatusTransitionError(
        this._status,
        'EN_REVISION_RECURSOS',
      );
    }
    if (!Number.isInteger(providerId) || providerId <= 0) {
      throw new InvalidFieldError(
        'awardedProviderId',
        'debe ser un entero positivo',
      );
    }
    if (!Number.isFinite(finalSubtotal) || finalSubtotal <= 0) {
      throw new InvalidAmountError('finalSubtotal', 'debe ser mayor a 0');
    }
    if (!Number.isFinite(finalIva) || finalIva < 0) {
      throw new InvalidAmountError('finalIva', 'debe ser mayor o igual a 0');
    }
    const subtotal = roundMoney(finalSubtotal);
    const iva = roundMoney(finalIva);
    const total = roundMoney(subtotal + iva);
    if (subtotal > MAX_MONEY_AMOUNT) {
      throw new InvalidAmountError(
        'finalSubtotal',
        `no puede ser mayor a ${formatMoney(MAX_MONEY_AMOUNT)}`,
      );
    }
    if (iva > MAX_MONEY_AMOUNT) {
      throw new InvalidAmountError(
        'finalIva',
        `no puede ser mayor a ${formatMoney(MAX_MONEY_AMOUNT)}`,
      );
    }
    if (total > MAX_MONEY_AMOUNT) {
      throw new InvalidAmountError(
        'totalAmountFinal',
        `no puede ser mayor a ${formatMoney(MAX_MONEY_AMOUNT)}`,
      );
    }
    this._awardedProviderId = providerId;
    this._finalSubtotal = subtotal;
    this._finalIva = iva;
    this._finalRetentionIva = 0;
    this._finalRetentionIsr = 0;
    this._totalAmountFinal = total;
  }
  startMarketStudy(): void {
    this.changeStatus('EN_REVISION_RECURSOS');
  }
  finishMarketStudy(): void {
    this.changeStatus('PENDIENTE_APROBACION_SUFICIENCIA');
  }
  approveBySufficiency(): void {
    if (this._status !== 'PENDIENTE_APROBACION_SUFICIENCIA') {
      throw new InvalidStatusTransitionError(
        this._status,
        'APRUEBA_SUFICIENCIA',
      );
    }
    if (
      this._awardedProviderId === null ||
      !Number.isInteger(this._awardedProviderId) ||
      this._awardedProviderId <= 0 ||
      !Number.isFinite(this._totalAmountFinal) ||
      this._totalAmountFinal <= 0
    ) {
      throw new FinalSufficiencyDataIncompleteError();
    }
    this.changeStatus('APRUEBA_SUFICIENCIA');
  }
  rejectFinalBySufficiency(justification?: string): void {
    if (this._status !== 'PENDIENTE_APROBACION_SUFICIENCIA') {
      throw new InvalidStatusTransitionError(
        this._status,
        'RECHAZA_SUFICIENCIA_FINAL',
      );
    }
    assertJustification(justification);
    this.changeStatus('RECHAZA_SUFICIENCIA_FINAL');
  }
  rejectByResources(justification?: string): void {
    if (
      this._status !== 'AUTORIZA_SUFICIENCIA' &&
      this._status !== 'EN_REVISION_RECURSOS'
    ) {
      throw new InvalidStatusTransitionError(this._status, 'RECHAZA_RECURSOS');
    }
    assertJustification(justification);
    this.changeStatus('RECHAZA_RECURSOS');
  }
  authorizePurchaseOrderByReview(): void {
    if (usesFinalRegistration(this._purchaseType ?? null)) {
      throw new InvalidPurchaseTypeForActionError(
        'autorizar la orden de compra',
        this._purchaseType ?? null,
      );
    }
    if (this._status !== 'APRUEBA_SUFICIENCIA') {
      throw new InvalidStatusTransitionError(
        this._status,
        'AUTORIZA_ORDEN_COMPRA',
      );
    }
    this.changeStatus('AUTORIZA_ORDEN_COMPRA');
  }
  // Adjudicación directa solo se finaliza con la orden de compra ya generada.
  finalizeByReview(hasPurchaseOrder: boolean): void {
    const finalRegistration = usesFinalRegistration(this._purchaseType ?? null);
    const requiredStatus: RequestStatus = finalRegistration
      ? 'APRUEBA_SUFICIENCIA'
      : 'AUTORIZA_ORDEN_COMPRA';
    if (this._status !== requiredStatus) {
      throw new InvalidStatusTransitionError(this._status, 'FINALIZADA');
    }
    if (!finalRegistration && !hasPurchaseOrder) {
      throw new PurchaseOrderRequiredError();
    }
    this.changeStatus('FINALIZADA');
  }

  // ==========================================
  // MÉTODOS PRIVADOS
  // ==========================================

  private syncStatusFromLeaderDecisions(): void {
    const hasRejected = this._requestComponents.some(
      (c) => c.leaderStatus === 'RECHAZADO',
    );
    if (hasRejected) {
      this.changeStatus('RECHAZA_LIDER');
      return;
    }

    const allApproved = this._requestComponents.every(
      (c) => c.leaderStatus === 'APROBADO',
    );
    if (allApproved) {
      this.changeStatus('APRUEBA_LIDER');
    }
  }

  private changeStatus(nextStatus: RequestStatus): void {
    const allowed = ALLOWED_STATUS_TRANSITIONS[this._status];
    if (!allowed.includes(nextStatus)) {
      throw new InvalidStatusTransitionError(this._status, nextStatus);
    }
    this._status = nextStatus;
  }

  private recalculateTotals(): void {
    // Ahora los productos ya traen su importe final, no se multiplica por quantity
    this._totalAmountEstimated = roundMoney(
      this._productItems.reduce((sum, item) => sum + item.estimatedAmount, 0),
    );

    this._totalAmountFinal = roundMoney(
      this._productItems.reduce((sum, item) => sum + item.finalAmount, 0),
    );
  }

  private validateEstimatedAmounts(): void {
    const sumProducts = roundMoney(
      this._productItems.reduce((sum, item) => sum + item.estimatedAmount, 0),
    );

    const sumComponents = roundMoney(
      this._requestComponents.reduce(
        (sum, comp) => sum + comp.estimatedAmount,
        0,
      ),
    );

    // Los montos ya vienen redondeados a 4 decimales: deben cuadrar exacto.
    const total = roundMoney(this._totalAmountEstimated);
    if (total > MAX_MONEY_AMOUNT) {
      throw new InvalidPurchaseRequestError(
        `El importe total estimado no puede ser mayor a ${formatMoney(MAX_MONEY_AMOUNT)}.`,
      );
    }

    // Productos vs Solicitud Total
    if (sumProducts !== total) {
      throw new ProductsAmountMismatchError(
        sumProducts,
        this._totalAmountEstimated,
      );
    }

    // Componentes vs Solicitud Total
    if (sumComponents !== total) {
      throw new ComponentsAmountMismatchError(
        sumComponents,
        this._totalAmountEstimated,
      );
    }
  }
}
