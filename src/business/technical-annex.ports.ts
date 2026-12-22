import type { PurchaseType, RequestStatus } from './purchase-request.model';
import type {
  InboxSummary,
  PurchaseRequestRequesterView,
  PurchaseRequestView,
  StatusGroup,
  StatusGroupCondition,
} from './purchase-request.ports';
import type { TechnicalAnnexHeaderInput } from './technical-annex.model';

export interface TechnicalAnnexSummaryItem {
  id: string;
  purchaseRequestId: string;
  requestNumber: number;
  segmentNumber: number;
  folio: string;
  purchaseType: PurchaseType;
  requestStatus: RequestStatus;
  statusGroup: StatusGroup;
  educationalProgram: string | null;
  projectCode: string | null;
  projectName: string | null;
  resourceScheduleMonth: string | null;
  resourceScheduleMonthLabel: string;
  subtotal: number;
  iva: number;
  total: number;
  itemsCount: number;
  requester: PurchaseRequestRequesterView;
  createdAt: Date;
  updatedAt: Date;
}

export interface PaginatedTechnicalAnnexes {
  data: TechnicalAnnexSummaryItem[];
  meta: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
  summary: InboxSummary;
}

export interface TechnicalAnnexItemView {
  id: string;
  productItemId: string | null;
  requestComponentId: string | null;
  position: number;
  budgetItemCode: string;
  quantity: number;
  measurementUnitName: string;
  componentCode: string;
  activityCode: string;
  fundingSourceName: string;
  sourceFolio: string | null;
  technicalSpecifications: string;
  unitPrice: number;
  amount: number;
}

/** Fila lista para la vista previa y exportación del formato Excel (15 columnas + totales debajo de la tabla). */
export interface TechnicalAnnexPreviewRow {
  componentCode: string;
  activityCode: string;
  administrativeUnitCode: string;
  fundingSourceName: string;
  budgetItemCode: string;
  quantity: number;
  measurementUnitName: string;
  technicalSpecifications: string;
  unitPrice: number;
  amount: number;
  requesterFullName: string;
  educationalProgram: string;
  projectCode: string;
  projectName: string;
  resourceScheduleMonthLabel: string;
}

export interface TechnicalAnnexDetailView {
  id: string;
  purchaseRequestId: string;
  educationalProgram: string | null;
  projectCode: string | null;
  projectName: string | null;
  resourceScheduleMonth: string | null;
  resourceScheduleMonthLabel: string;
  subtotal: number;
  iva: number;
  total: number;
  createdBy: string;
  updatedBy: string;
  createdAt: Date;
  updatedAt: Date;
  request: PurchaseRequestView;
  items: TechnicalAnnexItemView[];
  previewRows: TechnicalAnnexPreviewRow[];
}

export interface ConsolidatedTechnicalAnnexView {
  ids: string[];
  folios: string[];
  previewRows: TechnicalAnnexPreviewRow[];
  subtotal: number;
  iva: number;
  total: number;
}

export interface ListTechnicalAnnexesQuery {
  status?: RequestStatus;
  statusGroup?: StatusGroup;
  search?: string;
  startDate?: string;
  endDate?: string;
  page: number;
  limit: number;
}

export interface ListTechnicalAnnexesRepoQuery {
  status?: RequestStatus;
  statusGroup?: StatusGroupCondition;
  search?: string;
  startDate?: string;
  endDate?: string;
  page: number;
  limit: number;
  stages: Record<StatusGroup, StatusGroupCondition>;
}

export interface SaveTechnicalAnnexInput extends TechnicalAnnexHeaderInput {
  purchaseRequestId: string;
}

// Solo los campos opcionales: los renglones salen de la solicitud (AT-14, AT-15).
export type UpdateTechnicalAnnexInput = TechnicalAnnexHeaderInput;

export abstract class TechnicalAnnexLogicI {
  abstract list(
    query: ListTechnicalAnnexesQuery,
  ): Promise<PaginatedTechnicalAnnexes>;
  abstract getById(
    id: string,
    viewerId: string,
    inbox?: 'resources' | 'review',
  ): Promise<TechnicalAnnexDetailView>;
  abstract getConsolidated(
    ids: string[],
    viewerId: string,
  ): Promise<ConsolidatedTechnicalAnnexView>;
  abstract create(
    viewerId: string,
    input: SaveTechnicalAnnexInput,
  ): Promise<TechnicalAnnexDetailView>;
  abstract update(
    id: string,
    viewerId: string,
    input: UpdateTechnicalAnnexInput,
  ): Promise<TechnicalAnnexDetailView>;
  abstract delete(id: string): Promise<void>;
}

export abstract class TechnicalAnnexRepositoryI {
  abstract list(
    query: ListTechnicalAnnexesRepoQuery,
  ): Promise<PaginatedTechnicalAnnexes>;
  abstract findById(
    id: string,
    viewerId: string,
    inbox?: 'resources' | 'review',
  ): Promise<TechnicalAnnexDetailView | null>;
  abstract findConsolidatedByIds(
    ids: string[],
    viewerId: string,
  ): Promise<ConsolidatedTechnicalAnnexView>;
  abstract createWithLock(
    viewerId: string,
    input: SaveTechnicalAnnexInput,
  ): Promise<string>;
  abstract updateWithLock(
    id: string,
    viewerId: string,
    input: UpdateTechnicalAnnexInput,
  ): Promise<void>;
  abstract deleteWithLock(id: string): Promise<void>;
}
