import { Injectable } from '@nestjs/common';
import type { ProductItem } from '../../business/product-item.model';
import {
  EDITABLE_REJECTION_STATUSES,
  PurchaseRequest,
  type PurchaseRequestID,
  type PurchaseRequestProps,
  type PurchaseType,
  type RequestStatus,
  STUDY_CLEARING_REJECTION_STATUSES,
  usesFinalRegistration,
} from '../../business/purchase-request.model';
import {
  RequestComponent,
  type ComponentLeaderStatus,
} from '../../business/request-component.model';
import type {
  AssignPurchaseTypeInput,
  FindInboxItemRepoQuery,
  HistoryEntry,
  InboxSummary,
  InboxVisibility,
  ListInboxRepoQuery,
  LockedRequestContext,
  PaginatedPurchaseRequests,
  PurchaseRequestComponentView,
  PurchaseRequestHistoryView,
  PurchaseRequestProductItemView,
  PurchaseRequestRepositoryI,
  PurchaseRequestView,
  RegisterFinalAwardInput,
  SaveRaasEntryInput,
  SegmentComponentAllocationInput,
  SegmentRequestInput,
  SendToSufficiencyInput,
  StatusGroup,
  StatusGroupCondition,
  SummarizeInboxRepoQuery,
} from '../../business/purchase-request.ports';
import {
  ActivityNotInComponentError,
  ActivityWithoutLeaderError,
  ComparativeChartLocksRequestError,
  AwardedQuoteIncompleteError,
  ComparativeChartRequiredError,
  ComponentReferenceNotFoundError,
  DuplicatedRequestComponentError,
  InvalidComponentFinalAmountsError,
  InvalidPurchaseTypeForActionError,
  InvalidSegmentationError,
  InvalidStatusTransitionError,
  ProductReferenceNotFoundError,
  ProviderNotFoundOrInactiveError,
  PurchaseRequestAlreadyPersistedError,
  PurchaseRequestIsosNotFoundError,
  PurchaseRequestNotCreatedError,
  PurchaseRequesterNotFoundError,
  SegmentationRequiresPurchaseTypeError,
  TechnicalAnnexLocksRequestError,
  TechnicalAnnexRequiredError,
} from '../../business/purchase-request.errors';
import {
  foreignKeyColumn,
  foreignKeyConstraint,
  isDeadlock,
  isDuplicateEntry,
  isForeignKeyViolation,
  LockTimeoutError,
} from './mariadb.errors';
import {
  REVIEW_PENDING_STATUSES,
  SUFFICIENCY_PENDING_STATUSES,
} from '../../business/purchase-request.stages';
import { ROLE } from '../../business/role-codes';
import { MariaDBRepository, type Row, type Tx } from './mariadb.repository';
import { formatMoney, roundMoney, sumMoney } from '../../business/money';
import { toInstitutionDateOnly } from '../../business/dates';
import {
  RAAS_ENTRY_FIELDS,
  emptyRaasEntry,
  type RaasEntry,
  type RaasEntryKey,
} from '../../business/raas-entry';
import type { RaasReportSourceRow } from '../../business/raas-report';
import type { ReportPeriod } from '../../business/report-period';
import { COMPARATIVE_CHART_PURCHASE_TYPES } from '../../business/comparative-chart.model';
import { TECHNICAL_ANNEX_PURCHASE_TYPES } from '../../business/technical-annex.model';
import {
  TAX_ADDRESS_COLUMN_LIST,
  taxAddressFromRow,
} from './provider.mariadb.repository';

type DatabasePurchaseRequestRow = {
  id: string;
  parent_request_id: string | null;
  request_year: number;
  request_number: number;
  segment_number: number;
  folio: string;
  requested_by: string;
  department_id?: number | null;
  status: RequestStatus;
  purchase_type: PurchaseType | null;
  awarded_provider_id: number | null;
  iso_ids: unknown;
  justification: string;
  total_amount_estimated: string | number;
  final_subtotal: string | number;
  final_iva: string | number;
  final_retention_iva: string | number;
  final_retention_isr: string | number;
  total_amount_final: string | number;
  created_at: Date;
  updated_at: Date;
};

type DatabaseRequestComponentRow = {
  id: string;
  component_id: number;
  activity_id: number;
  funding_source_id: number;
  estimated_amount: string | number;
  final_amount: string | number;
  leader_id: string;
  leader_status: ComponentLeaderStatus;
  leader_decided_at: Date | null;
};

type DatabaseProductItemRow = {
  id: string;
  budget_item_id: number;
  measurement_unit_id: number;
  quantity: string | number;
  description: string;
  estimated_amount: string | number;
  final_amount: string | number;
  position: number;
};

// Columna de raas_entries de cada campo capturado (RAAS_ENTRY_FIELDS).
const RAAS_ENTRY_COLUMNS: Record<RaasEntryKey, string> = {
  budgetBranch: 'budget_branch',
  budgetUnit: 'budget_unit',
  budgetCategory: 'budget_category',
  expenseObject: 'expense_object',
  budgetProject: 'budget_project',
  authorizationLetterNumber: 'authorization_letter_number',
  contractNumber: 'contract_number',
  contractDate: 'contract_date',
  validityStartDate: 'validity_start_date',
  validityEndDate: 'validity_end_date',
  legalRepresentative: 'legal_representative',
  paymentMethod: 'payment_method',
  invoiceDate: 'invoice_date',
  invoiceFolio: 'invoice_folio',
  invoiceNumber: 'invoice_number',
  invoiceFiscalFolio: 'invoice_fiscal_folio',
  financialResourcesDeliveryDate: 'financial_resources_delivery_date',
  contractSigningDate: 'contract_signing_date',
  contractExpirationDate: 'contract_expiration_date',
  goodsDeliveryDate: 'goods_delivery_date',
  advanceAmount: 'advance_amount',
  paymentPolicy: 'payment_policy',
  paymentDate: 'payment_date',
  instituteBankAccount: 'institute_bank_account',
  penaltyPercentage: 'penalty_percentage',
  penaltyAmount: 'penalty_amount',
  advanceGuaranteeAmount: 'advance_guarantee_amount',
  hiddenDefectsGuaranteeAmount: 'hidden_defects_guarantee_amount',
  performanceGuaranteeAmount: 'performance_guarantee_amount',
  committed: 'committed',
  accrued: 'accrued',
  paid: 'paid',
};

const RAAS_ENTRY_NUMERIC_TYPES = new Set(['money', 'percentage']);

// Columnas de raas_entries para un SELECT; las fechas salen como 'YYYY-MM-DD'.
function raasEntrySelectList(alias: string): string {
  return RAAS_ENTRY_FIELDS.map((field) => {
    const column = RAAS_ENTRY_COLUMNS[field.key];
    return field.type === 'date'
      ? `DATE_FORMAT(${alias}.${column}, '%Y-%m-%d') AS ${column}`
      : `${alias}.${column}`;
  }).join(', ');
}

function raasTextValue(value: unknown, fieldKey: string): string {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'bigint') {
    return String(value);
  }
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return toInstitutionDateOnly(value);
  }
  throw new Error(
    `Valor inesperado de MariaDB en campo RAAS '${fieldKey}': ${typeof value}`,
  );
}

function raasEntryFromRow(row: Row): RaasEntry {
  const entry = emptyRaasEntry();
  for (const field of RAAS_ENTRY_FIELDS) {
    const value: unknown = row[RAAS_ENTRY_COLUMNS[field.key]];
    if (value === null || value === undefined) {
      continue;
    }
    if (field.type === 'check') {
      entry[field.key] = Boolean(value);
      continue;
    }
    entry[field.key] = RAAS_ENTRY_NUMERIC_TYPES.has(field.type)
      ? Number(value)
      : raasTextValue(value, field.key);
  }
  return entry;
}

type DatabaseRaasRow = {
  purchase_request_id: string;
  folio: string;
  request_created_at: Date;
  purchase_type: PurchaseType | null;
  final_subtotal: string | number;
  total_amount_final: string | number;
  final_retention_isr: string | number;
  requester_name: string;
  department_name: string;
  provider_name: string | null;
  provider_rfc: string | null;
  provider_email: string | null;
  delivery_date: string | null;
  distribution: unknown;
  product_items: unknown;
  quotes: unknown;
} & Partial<Record<(typeof TAX_ADDRESS_COLUMN_LIST)[number], string | null>>;

type DatabaseInboxRow = {
  id: string;
  parent_request_id: string | null;
  request_number: number;
  segment_number: number;
  folio: string;
  status: RequestStatus;
  purchase_type: PurchaseType | null;
  justification: string;
  total_amount_estimated: string | number;
  final_subtotal: string | number;
  final_iva: string | number;
  final_retention_iva: string | number;
  final_retention_isr: string | number;
  total_amount_final: string | number;
  awarded_provider_id: number | null;
  awarded_provider_rfc: string | null;
  awarded_provider_name: string | null;
  awarded_provider_bank: string | null;
  awarded_provider_clabe: string | null;
  awarded_provider_email: string | null;
  comparative_chart_id: string | null;
  comparative_chart_highest_score: number | null;
  comparative_chart_total_amount: string | number | null;
  comparative_chart_awarded_provider_name: string | null;
  comparative_chart_updated_at: Date | null;
  has_purchase_order: number | boolean;
  technical_annex_id: string | null;
  technical_annex_subtotal: string | number | null;
  technical_annex_iva: string | number | null;
  technical_annex_total: string | number | null;
  technical_annex_has_segmented_items: number | boolean;
  technical_annex_updated_at: Date | null;
  created_at: Date;
  updated_at: Date;
  requester_id: string;
  requester_title: string | null;
  requester_first_name: string;
  requester_last_name: string;
  requester_email: string;
  department_id: number;
  department_name: string;
  status_group: StatusGroup;
  isos: unknown;
  components: unknown;
  product_items: unknown;
  history: unknown;
};

const RESOURCES_VISIBLE_STATUSES: readonly RequestStatus[] = [
  'AUTORIZA_SUFICIENCIA',
  'EN_REVISION_RECURSOS',
  'RECHAZA_RECURSOS',
  'PENDIENTE_APROBACION_SUFICIENCIA',
  'APRUEBA_SUFICIENCIA',
  'AUTORIZA_ORDEN_COMPRA',
  'RECHAZA_SUFICIENCIA_FINAL',
  'FINALIZADA',
];

const FOLIO_LOCK = { name: 'purchase_request_folio', timeoutSeconds: 5 };
const MAX_FOLIO_ATTEMPTS = 3;
class FolioConflictError extends Error {}

const ANNEX_DISTRIBUTION_REQUIRED =
  'una distribución con partidas en el anexo técnico debe conservarse en al menos uno de los folios.';
const ORIGINAL_DISTRIBUTION_REQUIRED =
  'conserva en el folio original las distribuciones de las partidas del anexo técnico que permanecen en él.';

// Proveedor y montos finales con los que Recursos Materiales cierra el estudio.
type FinalAward = {
  awardedProviderId: number;
  finalSubtotal: number;
  finalIva: number;
  finalRetentionIva: number;
  finalRetentionIsr: number;
  finalTotal: number;
};

type VisibilitySql = {
  // Condición del WHERE sobre pr (puede usar me.uid)
  where: string;
  params: unknown[];
  // Condición extra sobre rc para las filas que se regresan
  componentsFilter: string;
};

@Injectable()
export class PurchaseRequestRepository
  extends MariaDBRepository<PurchaseRequest>
  implements PurchaseRequestRepositoryI
{
  async save(request: PurchaseRequest): Promise<PurchaseRequestID> {
    if (request.id) {
      throw new PurchaseRequestAlreadyPersistedError();
    }

    for (let attempt = 1; attempt <= MAX_FOLIO_ATTEMPTS; attempt++) {
      try {
        return await this.withTransaction(
          (tx) => this.saveNewRequest(tx, request),
          FOLIO_LOCK,
        );
      } catch (error) {
        if (
          !(error instanceof FolioConflictError) &&
          !(error instanceof LockTimeoutError) &&
          !isDeadlock(error)
        ) {
          throw error;
        }
      }
    }
    throw new PurchaseRequestNotCreatedError();
  }

  private async saveNewRequest(
    tx: Tx,
    request: PurchaseRequest,
  ): Promise<PurchaseRequestID> {
    const id = await this.insertPurchaseRequest(tx, request);
    await this.insertPurchaseRequestIsos(tx, id, request.isoIds);

    for (const component of request.requestComponents) {
      await this.insertRequestComponent(tx, id, component);
    }

    // position conserva el orden en que el solicitante capturó los productos
    for (const [position, item] of request.productItems.entries()) {
      await this.insertProductItem(tx, id, item, position);
    }

    return id;
  }

  async resubmitWithLock(
    id: PurchaseRequestID,
    requesterId: string,
    request: PurchaseRequest,
  ): Promise<boolean> {
    return this.withTransaction(async (tx) => {
      const requestRows = (await this.executeOn(
        tx,
        `SELECT id, requested_by, status
         FROM purchase_requests
         WHERE id = ?
         FOR UPDATE`,
        [id],
      )) as Array<{ id: string; requested_by: string; status: RequestStatus }>;

      const existing = requestRows[0];
      if (!existing || existing.requested_by !== requesterId) {
        return false;
      }

      if (!EDITABLE_REJECTION_STATUSES.includes(existing.status)) {
        throw new InvalidStatusTransitionError(existing.status, 'SOLICITADO');
      }

      await this.deleteStudyDocuments(tx, id);

      await this.executeOn(
        tx,
        `UPDATE purchase_requests
         SET status = 'SOLICITADO',
             purchase_type = NULL,
             awarded_provider_id = NULL,
             justification = ?,
             total_amount_estimated = ?,
             final_subtotal = 0.00,
             final_iva = 0.00,
             final_retention_iva = 0.00,
             final_retention_isr = 0.00,
             total_amount_final = 0.00
         WHERE id = ?`,
        [request.justification, request.totalAmountEstimated, id],
      );

      await this.executeOn(
        tx,
        'DELETE FROM purchase_request_isos WHERE purchase_request_id = ?',
        [id],
      );
      await this.insertPurchaseRequestIsos(tx, id, request.isoIds);

      // ON DELETE SET NULL conserva las decisiones previas de líderes en el historial.
      await this.executeOn(
        tx,
        'DELETE FROM request_components WHERE purchase_request_id = ?',
        [id],
      );
      for (const component of request.requestComponents) {
        await this.insertRequestComponent(tx, id, component);
      }

      await this.executeOn(
        tx,
        'DELETE FROM product_items WHERE purchase_request_id = ?',
        [id],
      );
      for (const [position, item] of request.productItems.entries()) {
        await this.insertProductItem(tx, id, item, position);
      }

      await this.executeOn(
        tx,
        `INSERT INTO purchase_request_history
           (purchase_request_id, request_component_id, status_before, status_after,
            decision, user_id, justification)
         VALUES (?, NULL, ?, 'SOLICITADO', 'REENVIADO', ?, NULL)`,
        [id, existing.status, requesterId],
      );

      return true;
    });
  }

  // Un solo recorrido: el total de la bandeja y cuántas hay en cada etapa.
  async summarizeInbox(query: SummarizeInboxRepoQuery): Promise<InboxSummary> {
    const visibility = this.buildVisibilitySql(query.visibility);
    const groups = Object.entries(query.groups) as [
      StatusGroup,
      StatusGroupCondition,
    ][];

    const selects: string[] = [];
    const selectParams: unknown[] = [];
    for (const [name, condition] of groups) {
      const group = this.buildStatusGroupSql(condition);
      selects.push(
        `SUM(CASE WHEN ${group.sql} THEN 1 ELSE 0 END) AS \`${name}\``,
      );
      selectParams.push(...group.params);
    }

    // Los parámetros del SELECT van antes que el de me.uid (FROM) y los del WHERE.
    const rows = await this.execute(
      `SELECT COUNT(*) AS total, ${selects.join(', ')}
       FROM purchase_requests pr
       CROSS JOIN (SELECT ? AS uid) me
       WHERE ${visibility.where}`,
      [...selectParams, query.viewerId, ...visibility.params],
    );

    const row = rows[0] ?? {};
    return {
      total: Number(row.total ?? 0),
      byGroup: Object.fromEntries(
        groups.map(([name]) => [name, Number(row[name] ?? 0)]),
      ) as Record<StatusGroup, number>,
    };
  }

  async listInbox(
    query: ListInboxRepoQuery,
  ): Promise<PaginatedPurchaseRequests> {
    const offset = (query.page - 1) * query.limit;
    const visibility = this.buildVisibilitySql(
      query.visibility,
      query.leaderStatus,
    );

    const conditions = [visibility.where];
    const params: unknown[] = [...visibility.params];

    if (query.status) {
      conditions.push('pr.status = ?');
      params.push(query.status);
    }

    if (query.unclassified) {
      conditions.push(
        "pr.status = 'AUTORIZA_SUFICIENCIA' AND pr.purchase_type IS NULL",
      );
    }

    if (query.purchaseTypes && query.purchaseTypes.length > 0) {
      conditions.push(
        `pr.purchase_type IN (${this.placeholders(query.purchaseTypes)})`,
      );
      params.push(...query.purchaseTypes);
    }

    if (query.excludeRejected) {
      const rejected = this.buildStatusGroupSql(query.stages.rechazadas);
      conditions.push(`NOT (${rejected.sql})`);
      params.push(...rejected.params);
    }

    if (query.excludeFinalized) {
      conditions.push("pr.status <> 'FINALIZADA'");
    }

    if (query.statusGroup) {
      const group = this.buildStatusGroupSql(query.statusGroup);
      conditions.push(group.sql);
      params.push(...group.params);
    }

    if (query.search) {
      conditions.push(
        '(pr.folio LIKE ? OR CAST(pr.request_number AS CHAR) LIKE ?)',
      );
      const pattern = this.containsPattern(query.search);
      params.push(pattern, pattern);
    }

    const whereSql = conditions.join(' AND ');

    const countRows = await this.execute(
      `SELECT COUNT(*) AS total
       FROM purchase_requests pr
       CROSS JOIN (SELECT ? AS uid) me
       WHERE ${whereSql}`,
      [query.viewerId, ...params],
    );

    const total = Number(countRows[0]?.total ?? 0);
    const totalPages = total === 0 ? 0 : Math.ceil(total / query.limit);

    const select = this.buildViewSelectSql(
      visibility.componentsFilter,
      query.stages,
      query.viewerId,
    );
    const defaultOrder =
      'pr.request_year DESC, pr.request_number DESC, pr.segment_number ASC';
    let orderBy = defaultOrder;
    let orderParams: unknown[] = [];
    if (query.prioritizeUnclassified) {
      orderBy = `(pr.status = 'AUTORIZA_SUFICIENCIA' AND pr.purchase_type IS NULL) DESC, ${defaultOrder}`;
    } else if (query.prioritizePending) {
      const pending = this.buildStatusGroupSql(query.stages.por_validar);
      orderBy = `(${pending.sql}) DESC, ${defaultOrder}`;
      orderParams = pending.params;
    }
    const rows = (await this.execute(
      `${select.sql}
       WHERE ${whereSql}
       ORDER BY ${orderBy}
       LIMIT ? OFFSET ?`,
      [...select.params, ...params, ...orderParams, query.limit, offset],
    )) as DatabaseInboxRow[];

    return {
      data: rows.map((row) => this.mapRowToView(row)),
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages,
      },
    };
  }

  async findInboxItem(
    query: FindInboxItemRepoQuery,
  ): Promise<PurchaseRequestView | null> {
    const visibility = this.buildVisibilitySql(query.visibility);

    const select = this.buildViewSelectSql(
      visibility.componentsFilter,
      query.stages,
      query.viewerId,
    );
    const rows = (await this.execute(
      `${select.sql}
       WHERE pr.id = ? AND ${visibility.where}
       LIMIT 1`,
      [...select.params, query.id, ...visibility.params],
    )) as DatabaseInboxRow[];

    const row = rows[0];
    return row ? this.mapRowToView(row) : null;
  }

  // El FOR UPDATE sobre la solicitud serializa las decisiones concurrentes
  // (p. ej. dos líderes aprobando al mismo tiempo).
  async updateWithLock(
    id: PurchaseRequestID,
    change: (
      request: PurchaseRequest,
      locked: LockedRequestContext,
    ) => HistoryEntry,
  ): Promise<boolean> {
    return this.withTransaction(async (tx) => {
      // La orden de compra también bloquea esta fila al crearse, así que lo que se lee aquí no cambia.
      const requestRows = await this.executeOn(
        tx,
        `SELECT pr.*, NULL AS iso_ids,
                EXISTS (SELECT 1 FROM purchase_orders po
                        WHERE po.purchase_request_id = pr.id) AS has_purchase_order
         FROM purchase_requests pr
         WHERE pr.id = ?
         FOR UPDATE`,
        [id],
      );
      if (!requestRows[0]) return false;

      const componentRows = (await this.executeOn(
        tx,
        `SELECT id, component_id, activity_id, funding_source_id,
                estimated_amount, final_amount,
                leader_id, leader_status, leader_decided_at
         FROM request_components
         WHERE purchase_request_id = ?
         FOR UPDATE`,
        [id],
      )) as DatabaseRequestComponentRow[];

      // Solo se carga lo que las decisiones necesitan: cabecera y filas.
      const request = PurchaseRequest.rehydrate({
        ...this.toDomainProps(requestRows[0] as DatabasePurchaseRequestRow),
        requestComponents: componentRows.map((row) =>
          RequestComponent.rehydrate({
            id: row.id,
            purchaseRequestId: id,
            componentId: Number(row.component_id),
            activityId: Number(row.activity_id),
            fundingSourceId: Number(row.funding_source_id),
            estimatedAmount: Number(row.estimated_amount),
            finalAmount: Number(row.final_amount),
            leaderId: row.leader_id,
            leaderStatus: row.leader_status,
            leaderDecidedAt: row.leader_decided_at,
          }),
        ),
      });

      const entry = change(request, {
        hasPurchaseOrder: Boolean(Number(requestRows[0].has_purchase_order)),
      });

      if (request.status !== requestRows[0].status) {
        await this.lockRoleForPendingStatus(tx, request.status);
      }
      await this.executeOn(
        tx,
        `UPDATE purchase_requests SET status = ? WHERE id = ?`,
        [request.status, id],
      );

      if (STUDY_CLEARING_REJECTION_STATUSES.includes(request.status)) {
        await this.clearMarketStudyOnRejection(tx, id);
      }

      for (const row of request.requestComponents) {
        await this.executeOn(
          tx,
          `UPDATE request_components
           SET leader_status = ?, leader_decided_at = ?
           WHERE id = ?`,
          [row.leaderStatus, row.leaderDecidedAt, row.id],
        );
      }

      await this.executeOn(
        tx,
        `INSERT INTO purchase_request_history
           (purchase_request_id, request_component_id, status_before, status_after,
            decision, user_id, justification)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          entry.requestComponentId ?? null,
          entry.statusBefore,
          entry.statusAfter,
          entry.decision,
          entry.userId,
          entry.justification?.trim() || null,
        ],
      );

      return true;
    });
  }

  async assignPurchaseTypeWithLock(
    input: AssignPurchaseTypeInput,
  ): Promise<boolean> {
    return this.withTransaction(async (tx) => {
      const requestRows = (await this.executeOn(
        tx,
        `SELECT pr.*, NULL AS iso_ids
         FROM purchase_requests pr
         WHERE pr.id = ?
         FOR UPDATE`,
        [input.purchaseRequestId],
      )) as DatabasePurchaseRequestRow[];
      const row = requestRows[0];
      if (!row || !RESOURCES_VISIBLE_STATUSES.includes(row.status)) {
        return false;
      }

      if (row.status === 'EN_REVISION_RECURSOS') {
        await this.assertNoStudyDocumentsLock(tx, input.purchaseRequestId);
      } else if (row.status === 'AUTORIZA_SUFICIENCIA') {
        if (!COMPARATIVE_CHART_PURCHASE_TYPES.includes(input.purchaseType)) {
          await this.executeOn(
            tx,
            `DELETE FROM comparative_charts WHERE purchase_request_id = ?`,
            [input.purchaseRequestId],
          );
        }
        if (!TECHNICAL_ANNEX_PURCHASE_TYPES.includes(input.purchaseType)) {
          await this.executeOn(
            tx,
            `DELETE FROM technical_annexes WHERE purchase_request_id = ?`,
            [input.purchaseRequestId],
          );
        }
      }

      const request = PurchaseRequest.rehydrate(this.toDomainProps(row));
      const statusBefore = request.status;
      const transitioned = request.assignPurchaseType(input.purchaseType);

      await this.executeOn(
        tx,
        `UPDATE purchase_requests SET purchase_type = ?, status = ? WHERE id = ?`,
        [request.purchaseType, request.status, input.purchaseRequestId],
      );

      if (transitioned) {
        await this.executeOn(
          tx,
          `INSERT INTO purchase_request_history
             (purchase_request_id, request_component_id, status_before, status_after,
              decision, user_id, justification)
           VALUES (?, NULL, ?, ?, 'APROBADO', ?, NULL)`,
          [input.purchaseRequestId, statusBefore, request.status, input.userId],
        );
      }

      return true;
    });
  }

  async segmentWithLock(
    input: SegmentRequestInput,
  ): Promise<{ derivedId: PurchaseRequestID } | null> {
    return this.withTransaction(async (tx) => {
      const requestRows = (await this.executeOn(
        tx,
        `SELECT pr.*, NULL AS iso_ids
         FROM purchase_requests pr
         WHERE pr.id = ?
         FOR UPDATE`,
        [input.purchaseRequestId],
      )) as DatabasePurchaseRequestRow[];
      const row = requestRows[0];
      if (!row || !RESOURCES_VISIBLE_STATUSES.includes(row.status)) {
        return null;
      }

      if (!row.purchase_type) {
        throw new SegmentationRequiresPurchaseTypeError();
      }
      if (row.status !== 'EN_REVISION_RECURSOS') {
        throw new InvalidStatusTransitionError(
          row.status,
          'EN_REVISION_RECURSOS',
        );
      }

      const productRows = (await this.executeOn(
        tx,
        `SELECT id, budget_item_id, measurement_unit_id, quantity, description,
                estimated_amount, final_amount, position
         FROM product_items
         WHERE purchase_request_id = ?
         ORDER BY position ASC
         FOR UPDATE`,
        [input.purchaseRequestId],
      )) as DatabaseProductItemRow[];

      if (productRows.length <= 1) {
        throw new InvalidSegmentationError(
          'la solicitud debe tener más de 1 producto para segmentarse.',
        );
      }

      const selectedSet = new Set(input.productItemIds);
      if (selectedSet.size !== input.productItemIds.length) {
        throw new InvalidSegmentationError(
          'no se permiten productos duplicados.',
        );
      }
      if (selectedSet.size === 0) {
        throw new InvalidSegmentationError(
          'debes seleccionar al menos 1 producto para el subfolio.',
        );
      }
      const existingIds = new Set(productRows.map((p) => p.id));
      for (const id of selectedSet) {
        if (!existingIds.has(id)) {
          throw new InvalidSegmentationError(
            `el producto '${id}' no pertenece a esta solicitud.`,
          );
        }
      }
      const remainingItems = productRows.filter((p) => !selectedSet.has(p.id));
      const movedItems = productRows.filter((p) => selectedSet.has(p.id));
      if (remainingItems.length === 0) {
        throw new InvalidSegmentationError(
          'la solicitud original debe conservar al menos 1 producto.',
        );
      }

      const originalEstimated = sumMoney(
        remainingItems.map((p) => Number(p.estimated_amount)),
      );
      const derivedEstimated = sumMoney(
        movedItems.map((p) => Number(p.estimated_amount)),
      );

      const componentRows = (await this.executeOn(
        tx,
        `SELECT id, component_id, activity_id, funding_source_id,
                estimated_amount, final_amount, leader_id, leader_status, leader_decided_at
         FROM request_components
         WHERE purchase_request_id = ?
         ORDER BY id ASC
         FOR UPDATE`,
        [input.purchaseRequestId],
      )) as DatabaseRequestComponentRow[];

      const maxRows = await this.executeOn(
        tx,
        `SELECT COALESCE(MAX(segment_number), 0) AS max_segment
         FROM purchase_requests
         WHERE request_year = ? AND request_number = ?
         FOR UPDATE`,
        [row.request_year, row.request_number],
      );
      const nextSegment = Number(maxRows[0]?.max_segment ?? 0) + 1;
      const rootParentId = row.parent_request_id ?? row.id;

      const insertedDerived = await this.executeOn(
        tx,
        `INSERT INTO purchase_requests
           (parent_request_id, request_year, request_number, segment_number, requested_by,
            department_id, status, purchase_type, awarded_provider_id, justification,
            total_amount_estimated, final_subtotal, final_iva,
            final_retention_iva, final_retention_isr, total_amount_final)
         VALUES (?, ?, ?, ?, ?, ?, 'AUTORIZA_SUFICIENCIA', NULL, NULL, ?, ?, 0.00, 0.00, 0.00, 0.00, 0.00)
         RETURNING id, folio`,
        [
          rootParentId,
          row.request_year,
          row.request_number,
          nextSegment,
          row.requested_by,
          row.department_id ?? null,
          row.justification,
          derivedEstimated,
        ],
      );
      const derivedId = insertedDerived[0]?.id as string | undefined;
      const derivedFolio = insertedDerived[0]?.folio as string | undefined;
      if (!derivedId || !derivedFolio) {
        throw new PurchaseRequestNotCreatedError();
      }

      await this.executeOn(
        tx,
        `INSERT INTO purchase_request_isos (purchase_request_id, iso_id)
         SELECT ?, iso_id
         FROM purchase_request_isos
         WHERE purchase_request_id = ?`,
        [derivedId, input.purchaseRequestId],
      );

      const originalAllocations = this.resolveSegmentComponents(
        componentRows,
        input.originalComponents,
        originalEstimated,
        'la solicitud original',
      );
      const derivedAllocations = this.resolveSegmentComponents(
        componentRows,
        input.derivedComponents,
        derivedEstimated,
        'el subfolio',
      );

      const originalKeepIds = new Set(originalAllocations.map((a) => a.row.id));
      const componentIdMap = new Map<string, string>();
      for (const { row: comp, estimatedAmount } of derivedAllocations) {
        const insertedComp = await this.executeOn(
          tx,
          `INSERT INTO request_components
             (purchase_request_id, component_id, activity_id, funding_source_id,
              estimated_amount, final_amount, leader_id, leader_status, leader_decided_at)
           VALUES (?, ?, ?, ?, ?, 0.00, ?, ?, ?)
           RETURNING id`,
          [
            derivedId,
            comp.component_id,
            comp.activity_id,
            comp.funding_source_id,
            estimatedAmount,
            comp.leader_id,
            comp.leader_status,
            comp.leader_decided_at,
          ],
        );
        if (!insertedComp[0]?.id) {
          throw new PurchaseRequestNotCreatedError();
        }
        componentIdMap.set(comp.id, String(insertedComp[0].id));
      }

      for (const { row: comp, estimatedAmount } of originalAllocations) {
        await this.executeOn(
          tx,
          `UPDATE request_components
           SET estimated_amount = ?, final_amount = 0.00
           WHERE id = ?`,
          [estimatedAmount, comp.id],
        );
      }

      await this.segmentAnnexItems(tx, {
        originalId: input.purchaseRequestId,
        derivedFolio,
        movedIds: selectedSet,
        originalKeepIds,
        componentIdMap,
      });

      // Al borrar una distribución, ON DELETE SET NULL desvincula su historial.
      await this.copySegmentApprovals(
        tx,
        input.purchaseRequestId,
        derivedId,
        componentIdMap,
      );

      const removedOriginalIds = componentRows
        .filter((comp) => !originalKeepIds.has(comp.id))
        .map((comp) => comp.id);
      if (removedOriginalIds.length > 0) {
        await this.executeOn(
          tx,
          `DELETE FROM request_components
           WHERE id IN (${this.placeholders(removedOriginalIds)})`,
          removedOriginalIds,
        );
      }

      // Desplazar temporalmente las posiciones para evitar colisiones en uq_product_item_position.
      await this.executeOn(
        tx,
        `UPDATE product_items
         SET position = position + 10000
         WHERE purchase_request_id = ?`,
        [input.purchaseRequestId],
      );

      for (const [pos, item] of movedItems.entries()) {
        await this.executeOn(
          tx,
          `UPDATE product_items
           SET purchase_request_id = ?, position = ?, final_amount = 0.00
           WHERE id = ?`,
          [derivedId, pos, item.id],
        );
      }

      for (const [pos, item] of remainingItems.entries()) {
        await this.executeOn(
          tx,
          `UPDATE product_items
           SET position = ?, final_amount = 0.00
           WHERE id = ?`,
          [pos, item.id],
        );
      }

      await this.executeOn(
        tx,
        `UPDATE purchase_requests
         SET total_amount_estimated = ?,
             awarded_provider_id = NULL,
             final_subtotal = 0.00,
             final_iva = 0.00,
             final_retention_iva = 0.00,
             final_retention_isr = 0.00,
             total_amount_final = 0.00
         WHERE id = ?`,
        [originalEstimated, input.purchaseRequestId],
      );

      const movedIds = movedItems.map((p) => p.id);
      await this.splitComparativeChartOnSegment(tx, {
        originalId: input.purchaseRequestId,
        derivedId,
        userId: input.userId,
        movedIds,
      });

      return { derivedId };
    });
  }

  async sendToSufficiencyWithLock(
    input: SendToSufficiencyInput,
  ): Promise<boolean> {
    return this.withTransaction(async (tx) => {
      const row = await this.findMarketStudyForUpdate(
        tx,
        input.purchaseRequestId,
        'PENDIENTE_APROBACION_SUFICIENCIA',
        'enviar a Suficiencia',
      );
      if (!row) {
        return false;
      }

      // Solo la Adjudicación directa pasa por la segunda revisión; Mostrador,
      // Invitación y Licitación terminan con el registro final (IL-02).
      if (
        row.purchase_type === null ||
        !COMPARATIVE_CHART_PURCHASE_TYPES.includes(row.purchase_type)
      ) {
        throw new InvalidPurchaseTypeForActionError(
          'enviar a Suficiencia',
          row.purchase_type,
        );
      }
      const chart = await this.findComparativeChartForUpdate(
        tx,
        input.purchaseRequestId,
      );
      if (!chart) {
        throw new ComparativeChartRequiredError();
      }
      const award = await this.applyComparativeChartAward(
        tx,
        input.purchaseRequestId,
        chart,
      );

      await this.lockRoleForPendingStatus(
        tx,
        'PENDIENTE_APROBACION_SUFICIENCIA',
      );
      await this.saveFinalAward(
        tx,
        input,
        award,
        'PENDIENTE_APROBACION_SUFICIENCIA',
      );
      return true;
    });
  }

  // Mostrador, Invitación y Licitación: el proveedor y el monto final cierran
  // la solicitud. Invitación y Licitación piden el Anexo Técnico guardado
  // (AT-05 a AT-07, IL-01).
  async registerFinalAwardWithLock(
    input: RegisterFinalAwardInput,
  ): Promise<boolean> {
    return this.withTransaction(async (tx) => {
      const action = 'registrar proveedor y monto final';
      const row = await this.findMarketStudyForUpdate(
        tx,
        input.purchaseRequestId,
        'APRUEBA_SUFICIENCIA',
        action,
      );
      if (!row) {
        return false;
      }
      if (!usesFinalRegistration(row.purchase_type)) {
        throw new InvalidPurchaseTypeForActionError(action, row.purchase_type);
      }

      // Mostrador no lleva Anexo Técnico; Invitación y Licitación sí (AT-06).
      if (
        row.purchase_type !== null &&
        TECHNICAL_ANNEX_PURCHASE_TYPES.includes(row.purchase_type)
      ) {
        const annexRows = await this.executeOn(
          tx,
          `SELECT id
           FROM technical_annexes
           WHERE purchase_request_id = ?
           LIMIT 1
           FOR UPDATE`,
          [input.purchaseRequestId],
        );
        if (annexRows.length === 0) {
          throw new TechnicalAnnexRequiredError();
        }
      }

      const providerRows = await this.executeOn(
        tx,
        `SELECT id FROM providers WHERE id = ? AND is_active = TRUE LIMIT 1`,
        [input.awardedProviderId],
      );
      if (providerRows.length === 0) {
        throw new ProviderNotFoundOrInactiveError(input.awardedProviderId);
      }

      const request = PurchaseRequest.rehydrate(this.toDomainProps(row));
      request.applyFinalRegistrationAward(
        input.awardedProviderId,
        input.finalSubtotal,
        input.finalIva,
      );

      // El importe por partida no se conoce: la página 1 lo deja en blanco (IL-06).
      await this.executeOn(
        tx,
        `UPDATE product_items
         SET final_amount = 0.00
         WHERE purchase_request_id = ?`,
        [input.purchaseRequestId],
      );

      await this.lockRoleForPendingStatus(tx, 'APRUEBA_SUFICIENCIA');
      await this.saveFinalAward(
        tx,
        input,
        {
          awardedProviderId: input.awardedProviderId,
          finalSubtotal: request.finalSubtotal,
          finalIva: request.finalIva,
          finalRetentionIva: 0,
          finalRetentionIsr: 0,
          finalTotal: request.totalAmountFinal,
        },
        'APRUEBA_SUFICIENCIA',
      );
      return true;
    });
  }

  // Reporte RAAS: solicitudes creadas en el periodo, en cualquier estado. Un
  // subfolio toma la fecha de su solicitud original.
  async findRaasReportRows(
    period: ReportPeriod,
  ): Promise<RaasReportSourceRow[]> {
    const rows = (await this.execute(
      `SELECT pr.id AS purchase_request_id, pr.folio, pr.purchase_type,
              COALESCE(parent.created_at, pr.created_at) AS request_created_at,
              pr.final_subtotal, pr.total_amount_final, pr.final_retention_isr,
              CONCAT_WS(' ', u.title, u.first_name, u.last_name) AS requester_name,
              d.name AS department_name,
              ap.name AS provider_name, ap.rfc AS provider_rfc,
              ap.email AS provider_email,
              ${TAX_ADDRESS_COLUMN_LIST.map((column) => `ap.${column}`).join(', ')},
              DATE_FORMAT(COALESCE(po.delivery_date, cc.delivery_date), '%Y-%m-%d') AS delivery_date,
              ${raasEntrySelectList('re')},
              (SELECT JSON_ARRAYAGG(JSON_OBJECT(
                        'administrativeUnitCode', au.code,
                        'componentCode', c.code,
                        'activityCode', a.code,
                        'fundingSourceCode', fs.code,
                        'finalAmount', rc.final_amount)
                      ORDER BY c.code, a.code, fs.code)
               FROM request_components rc
               INNER JOIN components c ON c.id = rc.component_id
               INNER JOIN activities a ON a.id = rc.activity_id
               INNER JOIN administrative_units au ON au.id = c.administrative_unit_id
               INNER JOIN funding_sources fs ON fs.id = rc.funding_source_id
               WHERE rc.purchase_request_id = pr.id) AS distribution,
              (SELECT JSON_ARRAYAGG(JSON_OBJECT(
                        'description', pi.description,
                        'budgetItemCode', bi.code)
                      ORDER BY pi.position)
               FROM product_items pi
               INNER JOIN budget_items bi ON bi.id = pi.budget_item_id
               WHERE pi.purchase_request_id = pr.id) AS product_items,
              (SELECT JSON_ARRAYAGG(JSON_OBJECT(
                        'name', qp.name, 'rfc', qp.rfc, 'total', ccp.total)
                      ORDER BY ccp.position)
               FROM comparative_chart_providers ccp
               INNER JOIN providers qp ON qp.id = ccp.provider_id
               WHERE ccp.comparative_chart_id = cc.id) AS quotes
       FROM purchase_requests pr
       INNER JOIN users u ON u.id = pr.requested_by
       INNER JOIN departments d ON d.id = COALESCE(pr.department_id, u.department_id)
       LEFT JOIN purchase_requests parent ON parent.id = pr.parent_request_id
       LEFT JOIN providers ap ON ap.id = pr.awarded_provider_id
       LEFT JOIN comparative_charts cc ON cc.purchase_request_id = pr.id
       LEFT JOIN purchase_orders po ON po.purchase_request_id = pr.id
       LEFT JOIN raas_entries re ON re.purchase_request_id = pr.id
       WHERE COALESCE(parent.created_at, pr.created_at) >= TIMESTAMP(?)
         AND COALESCE(parent.created_at, pr.created_at) < TIMESTAMP(DATE_ADD(?, INTERVAL 1 DAY))
       ORDER BY pr.request_year ASC, pr.request_number ASC, pr.segment_number ASC`,
      [period.startDate, period.endDate],
    )) as DatabaseRaasRow[];

    return rows.map((row) => this.mapRaasRow(row));
  }

  async findRaasEntry(id: PurchaseRequestID): Promise<RaasEntry | null> {
    const rows = await this.execute(
      `SELECT pr.id, ${raasEntrySelectList('re')}
       FROM purchase_requests pr
       LEFT JOIN raas_entries re ON re.purchase_request_id = pr.id
       WHERE pr.id = ?`,
      [id],
    );
    return rows[0] ? raasEntryFromRow(rows[0]) : null;
  }

  async saveRaasEntry(input: SaveRaasEntryInput): Promise<boolean> {
    const columns = RAAS_ENTRY_FIELDS.map(
      (field) => RAAS_ENTRY_COLUMNS[field.key],
    );
    const values = RAAS_ENTRY_FIELDS.map((field) => input.entry[field.key]);

    return await this.withTransaction(async (tx) => {
      const request = await this.executeOn(
        tx,
        `SELECT id FROM purchase_requests WHERE id = ? FOR UPDATE`,
        [input.purchaseRequestId],
      );
      if (request.length === 0) {
        return false;
      }

      await this.executeOn(
        tx,
        `INSERT INTO raas_entries (purchase_request_id, ${columns.join(', ')}, updated_by)
         VALUES (${this.placeholders([input.purchaseRequestId, ...values, input.userId])})
         ON DUPLICATE KEY UPDATE ${[...columns, 'updated_by']
           .map((column) => `${column} = VALUES(${column})`)
           .join(', ')}`,
        [input.purchaseRequestId, ...values, input.userId],
      );
      return true;
    });
  }

  // Solicitud en estudio de mercado, bloqueada para cerrarlo. Null si Recursos
  // Materiales no la ve.
  private async findMarketStudyForUpdate(
    tx: Tx,
    id: PurchaseRequestID,
    target: RequestStatus,
    action: string,
  ): Promise<DatabasePurchaseRequestRow | null> {
    const rows = (await this.executeOn(
      tx,
      `SELECT pr.*, NULL AS iso_ids
       FROM purchase_requests pr
       WHERE pr.id = ?
       FOR UPDATE`,
      [id],
    )) as DatabasePurchaseRequestRow[];
    const row = rows[0];
    if (!row || !RESOURCES_VISIBLE_STATUSES.includes(row.status)) {
      return null;
    }
    if (row.status !== 'EN_REVISION_RECURSOS') {
      throw new InvalidStatusTransitionError(row.status, target);
    }
    if (!row.purchase_type) {
      throw new InvalidPurchaseTypeForActionError(action, null);
    }
    return row;
  }

  // Guarda proveedor y montos finales, los reparte entre las actividades y
  // registra el cambio de estado en el historial.
  private async saveFinalAward(
    tx: Tx,
    input: SendToSufficiencyInput,
    award: FinalAward,
    status: RequestStatus,
  ): Promise<void> {
    const finalTotal = award.finalTotal;
    const componentRows = (await this.executeOn(
      tx,
      `SELECT id, component_id, activity_id, funding_source_id,
              estimated_amount, final_amount, leader_id, leader_status, leader_decided_at
       FROM request_components
       WHERE purchase_request_id = ?
       FOR UPDATE`,
      [input.purchaseRequestId],
    )) as DatabaseRequestComponentRow[];

    if (componentRows.length === 1) {
      await this.executeOn(
        tx,
        `UPDATE request_components SET final_amount = ? WHERE id = ?`,
        [finalTotal, componentRows[0].id],
      );
    } else {
      const allocations = input.componentFinalAmounts ?? [];
      if (allocations.length !== componentRows.length) {
        throw new InvalidComponentFinalAmountsError(
          'debes distribuir manualmente el monto final entre todas las actividades de la solicitud.',
        );
      }
      const byId = new Map(allocations.map((a) => [a.requestComponentId, a]));
      if (byId.size !== componentRows.length) {
        throw new InvalidComponentFinalAmountsError(
          'hay actividades duplicadas o faltantes en la distribución.',
        );
      }

      let sumFinal = 0;
      for (const comp of componentRows) {
        const item = byId.get(comp.id);
        if (!item) {
          throw new InvalidComponentFinalAmountsError(
            `falta el monto para la actividad '${comp.id}'.`,
          );
        }
        if (item.finalAmount < 0) {
          throw new InvalidComponentFinalAmountsError(
            'ningún monto por actividad puede ser negativo.',
          );
        }
        const amount = roundMoney(item.finalAmount);
        sumFinal = sumMoney([sumFinal, amount]);
        await this.executeOn(
          tx,
          `UPDATE request_components SET final_amount = ? WHERE id = ?`,
          [amount, comp.id],
        );
      }

      if (sumFinal !== roundMoney(finalTotal)) {
        throw new InvalidComponentFinalAmountsError(
          `la suma de los montos por actividad (${formatMoney(sumFinal)}) debe coincidir con el monto final (${formatMoney(finalTotal)}).`,
        );
      }
    }
    await this.executeOn(
      tx,
      `UPDATE purchase_requests
       SET status = ?,
           awarded_provider_id = ?,
           final_subtotal = ?,
           final_iva = ?,
           final_retention_iva = ?,
           final_retention_isr = ?,
           total_amount_final = ?
       WHERE id = ?`,
      [
        status,
        award.awardedProviderId,
        award.finalSubtotal,
        award.finalIva,
        award.finalRetentionIva,
        award.finalRetentionIsr,
        finalTotal,
        input.purchaseRequestId,
      ],
    );

    await this.executeOn(
      tx,
      `INSERT INTO purchase_request_history
         (purchase_request_id, request_component_id, status_before, status_after,
          decision, user_id, justification)
       VALUES (?, NULL, 'EN_REVISION_RECURSOS', ?, 'APROBADO', ?, NULL)`,
      [input.purchaseRequestId, status, input.userId],
    );
  }

  private async deleteStudyDocuments(
    tx: Tx,
    id: PurchaseRequestID,
  ): Promise<void> {
    await this.executeOn(
      tx,
      'DELETE FROM comparative_charts WHERE purchase_request_id = ?',
      [id],
    );
    await this.executeOn(
      tx,
      'DELETE FROM technical_annexes WHERE purchase_request_id = ?',
      [id],
    );
  }

  private async clearMarketStudyOnRejection(
    tx: Tx,
    id: PurchaseRequestID,
  ): Promise<void> {
    await this.deleteStudyDocuments(tx, id);
    await this.executeOn(
      tx,
      'UPDATE request_components SET final_amount = 0.00 WHERE purchase_request_id = ?',
      [id],
    );
    await this.executeOn(
      tx,
      'UPDATE product_items SET final_amount = 0.00 WHERE purchase_request_id = ?',
      [id],
    );
    await this.executeOn(
      tx,
      `UPDATE purchase_requests
       SET purchase_type = NULL,
           awarded_provider_id = NULL,
           final_subtotal = 0.00,
           final_iva = 0.00,
           final_retention_iva = 0.00,
           final_retention_isr = 0.00,
           total_amount_final = 0.00
       WHERE id = ?`,
      [id],
    );
  }

  private async lockRoleForPendingStatus(
    tx: Tx,
    status: RequestStatus,
  ): Promise<void> {
    let roleCode: string;

    if (SUFFICIENCY_PENDING_STATUSES.includes(status)) {
      roleCode = ROLE.SUFICIENCIA_PRESUPUESTAL;
    } else if (REVIEW_PENDING_STATUSES.includes(status)) {
      roleCode = ROLE.SERVICIOS_ADMINISTRATIVOS;
    } else {
      return;
    }

    // Comparte el bloqueo del puesto con el relevo hasta el fin de la transacción.
    await this.executeOn(tx, 'SELECT id FROM roles WHERE code = ? FOR UPDATE', [
      roleCode,
    ]);
  }

  // ==========================================
  // Query Builders
  // ==========================================

  // Condición booleana sobre pr para una etapa (pestaña): sus estados, más SOLICITADO
  // según si algún líder ya decidió, o si a quien consulta (me.uid) le queda una fila pendiente.
  private buildStatusGroupSql(group: StatusGroupCondition): {
    sql: string;
    params: unknown[];
  } {
    const parts: string[] = [];
    const params: unknown[] = [];

    if (group.statuses.length > 0) {
      parts.push(`pr.status IN (${this.placeholders([...group.statuses])})`);
      params.push(...group.statuses);
    }

    if (group.solicitado) {
      const anyDecided = `EXISTS (
        SELECT 1 FROM request_components drc
        WHERE drc.purchase_request_id = pr.id AND drc.leader_status <> 'PENDIENTE'
      )`;
      const ownPending = `EXISTS (
        SELECT 1 FROM request_components orc
        WHERE orc.purchase_request_id = pr.id
          AND orc.leader_id = me.uid AND orc.leader_status = 'PENDIENTE'
      )`;
      const condition = {
        sin_decisiones: `NOT ${anyDecided}`,
        con_decisiones: anyDecided,
        fila_propia_pendiente: ownPending,
        sin_fila_propia_pendiente: `NOT ${ownPending}`,
      }[group.solicitado];
      parts.push(`(pr.status = 'SOLICITADO' AND ${condition})`);
    }

    return { sql: `(${parts.join(' OR ') || '1 = 0'})`, params };
  }

  private buildVisibilitySql(
    visibility: InboxVisibility,
    leaderStatus?: ComponentLeaderStatus,
  ): VisibilitySql {
    switch (visibility.kind) {
      case 'requester':
        return {
          where: 'pr.requested_by = me.uid',
          params: [],
          componentsFilter: '',
        };
      case 'leader':
        // El líder solo recibe sus filas: no ve cuánto se le pide a los demás.
        return {
          where: `EXISTS (
            SELECT 1
            FROM request_components lrc
            WHERE lrc.purchase_request_id = pr.id
              AND lrc.leader_id = me.uid
              ${leaderStatus ? 'AND lrc.leader_status = ?' : ''}
          )`,
          params: leaderStatus ? [leaderStatus] : [],
          componentsFilter: 'AND rc.leader_id = me.uid',
        };
      case 'statuses':
        return {
          where: `pr.status IN (${this.placeholders([...visibility.statuses])})`,
          params: [...visibility.statuses],
          componentsFilter: '',
        };
    }
  }

  // statusGroup se calcula con las etapas de la bandeja (CASE en el orden de las etapas).
  // `params` ya trae, en orden, los del CASE y el de me.uid (FROM): van antes que los del WHERE.
  private buildViewSelectSql(
    componentsFilter: string,
    stages: Record<StatusGroup, StatusGroupCondition>,
    viewerId: string,
  ): { sql: string; params: unknown[] } {
    const whens: string[] = [];
    const params: unknown[] = [];
    for (const [name, condition] of Object.entries(stages) as [
      StatusGroup,
      StatusGroupCondition,
    ][]) {
      const group = this.buildStatusGroupSql(condition);
      whens.push(`WHEN ${group.sql} THEN '${name}'`);
      params.push(...group.params);
    }

    return {
      params: [...params, viewerId],
      sql: `SELECT pr.id, pr.parent_request_id, pr.request_number, pr.segment_number, pr.folio,
              pr.status, pr.purchase_type, pr.justification,
              pr.total_amount_estimated, pr.final_subtotal, pr.final_iva,
              pr.final_retention_iva, pr.final_retention_isr, pr.total_amount_final,
              pr.created_at, pr.updated_at,
         ap.id AS awarded_provider_id,
         ap.rfc AS awarded_provider_rfc,
         ap.name AS awarded_provider_name,
         ap.bank AS awarded_provider_bank,
         ap.clabe AS awarded_provider_clabe,
         ap.email AS awarded_provider_email,
         cc.id AS comparative_chart_id,
         cc.highest_score AS comparative_chart_highest_score,
         ccp.total AS comparative_chart_total_amount,
         ccp_prov.name AS comparative_chart_awarded_provider_name,
         cc.updated_at AS comparative_chart_updated_at,
         ta.id AS technical_annex_id,
         ta.subtotal AS technical_annex_subtotal,
         ta.iva AS technical_annex_iva,
         ta.total AS technical_annex_total,
         EXISTS (SELECT 1
                 FROM technical_annex_items tai
                 WHERE tai.technical_annex_id = ta.id
                   AND tai.source_folio IS NOT NULL) AS technical_annex_has_segmented_items,
         ta.updated_at AS technical_annex_updated_at,
         EXISTS (SELECT 1 FROM purchase_orders po
                 WHERE po.purchase_request_id = pr.id) AS has_purchase_order,
         u.id AS requester_id,
         u.title AS requester_title,
         u.first_name AS requester_first_name,
         u.last_name AS requester_last_name,
         u.email AS requester_email,
         d.id AS department_id,
         d.name AS department_name,
         CASE ${whens.join(' ')} ELSE 'en_proceso' END AS status_group,
         (SELECT JSON_ARRAYAGG(JSON_OBJECT('id', i.id, 'name', i.name) ORDER BY i.id)
          FROM purchase_request_isos pri
          INNER JOIN isos i ON i.id = pri.iso_id
          WHERE pri.purchase_request_id = pr.id) AS isos,
         (SELECT JSON_ARRAYAGG(JSON_OBJECT(
                   'id', rc.id,
                   'componentId', c.id, 'componentCode', c.code, 'componentName', c.name,
                   'activityId', a.id, 'activityCode', a.code, 'activityName', a.name,
                   'administrativeUnitId', au.id, 'administrativeUnitCode', au.code,
                   'administrativeUnitName', au.name,
                   'fundingSourceId', fs.id, 'fundingSourceCode', fs.code,
                   'fundingSourceName', fs.name,
                   'estimatedAmount', rc.estimated_amount,
                   'finalAmount', rc.final_amount,
                   'leaderId', lu.id, 'leaderTitle', lu.title,
                   'leaderFirstName', lu.first_name, 'leaderLastName', lu.last_name,
                   'leaderStatus', rc.leader_status,
                   'leaderDecidedAt', rc.leader_decided_at)
                 ORDER BY c.code, a.code, fs.code)
          FROM request_components rc
          INNER JOIN components c ON c.id = rc.component_id
          INNER JOIN activities a ON a.id = rc.activity_id
          INNER JOIN administrative_units au ON au.id = c.administrative_unit_id
          INNER JOIN funding_sources fs ON fs.id = rc.funding_source_id
          INNER JOIN users lu ON lu.id = rc.leader_id
          WHERE rc.purchase_request_id = pr.id
            ${componentsFilter}) AS components,
         (SELECT JSON_ARRAYAGG(JSON_OBJECT(
                   'id', pi.id,
                   'budgetItemId', bi.id, 'budgetItemCode', bi.code, 'budgetItemName', bi.name,
                   'measurementUnitId', mu.id, 'measurementUnitName', mu.name,
                   'quantity', pi.quantity,
                   'description', pi.description,
                   'estimatedUnitPrice', pi.estimated_unit_price,
                   'estimatedAmount', pi.estimated_amount,
                   'finalAmount', pi.final_amount)
                 ORDER BY pi.position)
          FROM product_items pi
          INNER JOIN budget_items bi ON bi.id = pi.budget_item_id
          INNER JOIN measurement_units mu ON mu.id = pi.measurement_unit_id
          WHERE pi.purchase_request_id = pr.id) AS product_items,
         (SELECT JSON_ARRAYAGG(JSON_OBJECT(
                   'id', h.id,
                   'decision', h.decision,
                   'statusBefore', h.status_before,
                   'statusAfter', h.status_after,
                   'justification', h.justification,
                   'signerName', h.signer_name,
                   'userId', hu.id, 'userTitle', hu.title,
                   'userFirstName', hu.first_name, 'userLastName', hu.last_name,
                   'requestComponentId', h.request_component_id,
                   'activityId', ha.id, 'activityCode', ha.code, 'activityName', ha.name,
                   'createdAt', h.created_at)
                 ORDER BY h.created_at)
          FROM purchase_request_history h
          INNER JOIN users hu ON hu.id = h.user_id
          LEFT JOIN request_components hrc ON hrc.id = h.request_component_id
          LEFT JOIN activities ha ON ha.id = hrc.activity_id
          WHERE h.purchase_request_id = pr.id) AS history
       FROM purchase_requests pr
       INNER JOIN users u ON u.id = pr.requested_by
       INNER JOIN departments d ON d.id = COALESCE(pr.department_id, u.department_id)
       LEFT JOIN providers ap ON ap.id = pr.awarded_provider_id
       LEFT JOIN comparative_charts cc ON cc.purchase_request_id = pr.id
       LEFT JOIN comparative_chart_providers ccp
         ON ccp.comparative_chart_id = cc.id AND ccp.provider_id = cc.awarded_provider_id
       LEFT JOIN providers ccp_prov ON ccp_prov.id = cc.awarded_provider_id
       LEFT JOIN technical_annexes ta ON ta.purchase_request_id = pr.id
       CROSS JOIN (SELECT ? AS uid) me`,
    };
  }

  private mapRowToView(row: DatabaseInboxRow): PurchaseRequestView {
    return {
      id: row.id,
      parentRequestId: row.parent_request_id ?? null,
      requestNumber: Number(row.request_number),
      segmentNumber: Number(row.segment_number ?? 0),
      folio: row.folio ?? String(row.request_number),
      status: row.status,
      statusGroup: row.status_group,
      purchaseType: row.purchase_type ?? null,
      awardedProvider:
        row.awarded_provider_id &&
        row.awarded_provider_rfc &&
        row.awarded_provider_name
          ? {
              id: Number(row.awarded_provider_id),
              rfc: row.awarded_provider_rfc,
              name: row.awarded_provider_name,
              bank: row.awarded_provider_bank ?? null,
              clabe: row.awarded_provider_clabe ?? null,
              email: row.awarded_provider_email ?? null,
            }
          : null,
      justification: row.justification,
      totalAmountEstimated: Number(row.total_amount_estimated),
      finalSubtotal: Number(row.final_subtotal ?? 0),
      finalIva: Number(row.final_iva ?? 0),
      finalRetentionIva: Number(row.final_retention_iva ?? 0),
      finalRetentionIsr: Number(row.final_retention_isr ?? 0),
      totalAmountFinal: Number(row.total_amount_final),
      comparativeChart:
        row.comparative_chart_id &&
        row.comparative_chart_awarded_provider_name &&
        row.comparative_chart_updated_at
          ? {
              id: row.comparative_chart_id,
              highestScore: Number(row.comparative_chart_highest_score ?? 0),
              totalAmount: Number(row.comparative_chart_total_amount ?? 0),
              awardedProviderName: row.comparative_chart_awarded_provider_name,
              updatedAt: row.comparative_chart_updated_at,
            }
          : null,
      technicalAnnex:
        row.technical_annex_id && row.technical_annex_updated_at
          ? {
              id: row.technical_annex_id,
              subtotal: Number(row.technical_annex_subtotal ?? 0),
              iva: Number(row.technical_annex_iva ?? 0),
              total: Number(row.technical_annex_total ?? 0),
              hasSegmentedItems: Boolean(
                Number(row.technical_annex_has_segmented_items),
              ),
              updatedAt: row.technical_annex_updated_at,
            }
          : null,
      hasPurchaseOrder: Boolean(Number(row.has_purchase_order)),
      requester: {
        id: row.requester_id,
        title: row.requester_title ?? null,
        firstName: row.requester_first_name,
        lastName: row.requester_last_name,
        email: row.requester_email,
        department: {
          id: Number(row.department_id),
          name: row.department_name,
        },
      },
      isos: this.parseJsonArray(row.isos).map((item) => {
        const i = item as Record<string, unknown>;
        return { id: Number(i.id), name: String(i.name) };
      }),
      components: this.parseComponents(row.components),
      productItems: this.parseProductItems(row.product_items),
      history: this.parseHistory(row.history),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  // ==========================================
  // Validations & Inserts
  // ==========================================

  // La sesión ya tiene el bloqueo, incluso si aún no hay filas en el año.
  // Usar el mismo instante para el año y el alta evita cruzar la medianoche.
  private async nextRequestNumber(tx: Tx): Promise<{
    requestYear: number;
    requestNumber: number;
    createdAt: string;
  }> {
    const rows = await this.executeOn(
      tx,
      `SELECT CAST(CURRENT_TIMESTAMP AS CHAR) AS created_at,
              YEAR(CURRENT_DATE) AS request_year,
              COALESCE(MAX(request_number), 0) + 1 AS request_number
       FROM purchase_requests
       WHERE request_year = YEAR(CURRENT_DATE)`,
    );
    return {
      requestYear: Number(rows[0].request_year),
      requestNumber: Number(rows[0].request_number),
      createdAt: String(rows[0].created_at),
    };
  }

  private async insertPurchaseRequest(
    tx: Tx,
    request: PurchaseRequest,
  ): Promise<PurchaseRequestID> {
    const { requestYear, requestNumber, createdAt } =
      await this.nextRequestNumber(tx);
    let rows: Row[];

    try {
      rows = await this.executeOn(
        tx,
        `INSERT INTO purchase_requests
   (request_year, request_number, created_at, requested_by, department_id, status,
    purchase_type, justification, total_amount_estimated, total_amount_final)
      SELECT ?, ?, ?, u.id, u.department_id, ?, ?, ?, ?, ?
       FROM users u
         WHERE u.id = ?
           RETURNING id`,
        [
          requestYear,
          requestNumber,
          createdAt,
          request.status,
          request.purchaseType,
          request.justification,
          request.totalAmountEstimated,
          request.totalAmountFinal,
          request.requestedBy,
        ],
      );
    } catch (error) {
      if (isDuplicateEntry(error)) throw new FolioConflictError();
      if (isDeadlock(error)) throw error;
      if (isForeignKeyViolation(error)) {
        const col = foreignKeyColumn(error);
        if (col === 'requested_by') {
          throw new PurchaseRequesterNotFoundError(request.requestedBy);
        }
      }
      throw new PurchaseRequestNotCreatedError();
    }

    const id = rows[0]?.id as PurchaseRequestID | undefined;
    if (!id) {
      throw new PurchaseRequesterNotFoundError(request.requestedBy);
    }
    return id;
  }

  private async insertPurchaseRequestIsos(
    tx: Tx,
    purchaseRequestId: PurchaseRequestID,
    isoIds: number[],
  ): Promise<void> {
    // Los duplicados ya los rechaza el dominio; que la ISO exista lo garantiza la FK.
    for (const isoId of isoIds) {
      try {
        await this.executeOn(
          tx,
          `INSERT INTO purchase_request_isos (purchase_request_id, iso_id) VALUES (?, ?)`,
          [purchaseRequestId, isoId],
        );
      } catch (error) {
        if (
          isForeignKeyViolation(error) &&
          foreignKeyColumn(error) === 'iso_id'
        ) {
          throw new PurchaseRequestIsosNotFoundError([isoId]);
        }
        throw error;
      }
    }
  }

  // El líder de la fila se fija aquí con el líder activo de la actividad.

  private async insertRequestComponent(
    tx: Tx,
    purchaseRequestId: PurchaseRequestID,
    component: RequestComponent,
  ): Promise<void> {
    const [leader] = await this.executeOn(
      tx,
      `SELECT u.id
         FROM user_activities ua
         JOIN users u ON u.id = ua.user_id
        WHERE ua.activity_id = ? AND u.is_active = TRUE
        LOCK IN SHARE MODE`,
      [component.activityId],
    );
    if (!leader) {
      throw new ActivityWithoutLeaderError(component.activityId);
    }

    try {
      await this.executeOn(
        tx,
        `INSERT INTO request_components
           (purchase_request_id, component_id, activity_id, funding_source_id,
            estimated_amount, final_amount, leader_id)
                 VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          purchaseRequestId,
          component.componentId,
          component.activityId,
          component.fundingSourceId,
          component.estimatedAmount,
          component.finalAmount,
          leader.id,
        ],
      );
    } catch (error) {
      if (isDuplicateEntry(error)) {
        throw new DuplicatedRequestComponentError(
          component.componentId,
          component.activityId,
          component.fundingSourceId,
        );
      }
      if (isForeignKeyViolation(error)) {
        switch (foreignKeyConstraint(error)) {
          case 'fk_rc_component':
            throw new ComponentReferenceNotFoundError(
              'component',
              component.componentId,
            );
          case 'fk_rc_activity_component':
            throw new ActivityNotInComponentError(
              component.activityId,
              component.componentId,
            );
          case 'fk_rc_funding_source':
            throw new ComponentReferenceNotFoundError(
              'fundingSource',
              component.fundingSourceId,
            );
        }
      }
      throw error;
    }
  }

  private async insertProductItem(
    tx: Tx,
    purchaseRequestId: PurchaseRequestID,
    item: ProductItem,
    position: number,
  ): Promise<void> {
    try {
      await this.executeOn(
        tx,
        `INSERT INTO product_items
           (purchase_request_id, budget_item_id, measurement_unit_id,
            quantity, description, estimated_unit_price, estimated_amount, final_amount, position)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          purchaseRequestId,
          item.budgetItemId,
          item.measurementUnitId,
          item.quantity,
          item.description,
          item.estimatedUnitPrice,
          item.estimatedAmount,
          item.finalAmount,
          position,
        ],
      );
    } catch (error) {
      if (isForeignKeyViolation(error)) {
        const col = foreignKeyColumn(error);
        if (col === 'budget_item_id') {
          throw new ProductReferenceNotFoundError(
            'budgetItem',
            item.budgetItemId,
          );
        }
        if (col === 'measurement_unit_id') {
          throw new ProductReferenceNotFoundError(
            'measurementUnit',
            item.measurementUnitId,
          );
        }
      }
      throw error;
    }
  }

  // ==========================================
  // Hidratación / Parsing JSON
  // ==========================================

  private mapRaasRow(row: DatabaseRaasRow): RaasReportSourceRow {
    const products = this.parseJsonArray(row.product_items) as {
      description: string;
      budgetItemCode: string;
    }[];

    return {
      purchaseRequestId: row.purchase_request_id,
      folio: row.folio,
      requestDate: toInstitutionDateOnly(row.request_created_at),
      purchaseType: row.purchase_type,
      requesterName: row.requester_name,
      department: row.department_name,
      productDescriptions: products.map((item) => item.description),
      budgetItemCodes: products.map((item) => item.budgetItemCode),
      distribution: this.parseJsonArray(row.distribution).map((item) => {
        const rc = item as Record<string, unknown>;
        return {
          administrativeUnitCode: String(rc.administrativeUnitCode),
          componentCode: String(rc.componentCode),
          activityCode: String(rc.activityCode),
          fundingSourceCode: String(rc.fundingSourceCode),
          finalAmount: Number(rc.finalAmount),
        };
      }),
      quotes: this.parseJsonArray(row.quotes).map((item) => {
        const quote = item as Record<string, unknown>;
        return {
          name: String(quote.name),
          rfc: String(quote.rfc),
          total: Number(quote.total),
        };
      }),
      awardedProvider: row.provider_name
        ? {
            name: row.provider_name,
            rfc: String(row.provider_rfc),
            email: row.provider_email,
            taxAddress: taxAddressFromRow(row),
          }
        : null,
      deliveryDate: row.delivery_date,
      finalSubtotal: Number(row.final_subtotal),
      totalAmountFinal: Number(row.total_amount_final),
      finalRetentionIsr: Number(row.final_retention_isr),
      entry: raasEntryFromRow(row),
    };
  }

  private parseJsonArray(value: unknown): unknown[] {
    if (value === null || value === undefined) return [];
    const parsed = typeof value === 'string' ? JSON.parse(value) : value;
    return Array.isArray(parsed) ? parsed : [];
  }

  private parseIds(value: unknown): number[] {
    return this.parseJsonArray(value).map(Number);
  }

  // Dentro de JSON_OBJECT las fechas llegan como 'YYYY-MM-DD HH:MM:SS' (hora local, igual que el driver).
  private parseJsonDate(value: unknown): Date | null {
    if (typeof value !== 'string') return null;
    return new Date(value.replace(' ', 'T'));
  }

  private parseComponents(value: unknown): PurchaseRequestComponentView[] {
    return this.parseJsonArray(value).map((item) => {
      const c = item as Record<string, unknown>;
      return {
        id: String(c.id),
        component: {
          id: Number(c.componentId),
          code: String(c.componentCode),
          name: String(c.componentName),
        },
        activity: {
          id: Number(c.activityId),
          code: String(c.activityCode),
          name: String(c.activityName),
        },
        administrativeUnit: {
          id: Number(c.administrativeUnitId),
          code: String(c.administrativeUnitCode),
          name: String(c.administrativeUnitName),
        },
        fundingSource: {
          id: Number(c.fundingSourceId),
          code: String(c.fundingSourceCode),
          name: String(c.fundingSourceName),
        },
        estimatedAmount: Number(c.estimatedAmount),
        finalAmount: Number(c.finalAmount),
        leader: {
          id: String(c.leaderId),
          title: typeof c.leaderTitle === 'string' ? c.leaderTitle : null,
          firstName: String(c.leaderFirstName),
          lastName: String(c.leaderLastName),
        },
        leaderStatus: c.leaderStatus as ComponentLeaderStatus,
        leaderDecidedAt: this.parseJsonDate(c.leaderDecidedAt),
      };
    });
  }

  private parseHistory(value: unknown): PurchaseRequestHistoryView[] {
    const asString = (v: unknown): string | null =>
      typeof v === 'string' ? v : null;

    return this.parseJsonArray(value).map((item) => {
      const h = item as Record<string, unknown>;
      return {
        id: String(h.id),
        decision: h.decision as PurchaseRequestHistoryView['decision'],
        statusBefore: h.statusBefore as RequestStatus,
        statusAfter: asString(h.statusAfter) as RequestStatus | null,
        justification: asString(h.justification),
        user: {
          id: String(h.userId),
          title: asString(h.userTitle),
          firstName: String(h.userFirstName),
          lastName: String(h.userLastName),
        },
        signerName: asString(h.signerName),
        requestComponentId: asString(h.requestComponentId),
        activity:
          h.activityId === null || h.activityId === undefined
            ? null
            : {
                id: Number(h.activityId),
                code: String(h.activityCode),
                name: String(h.activityName),
              },
        createdAt: this.parseJsonDate(h.createdAt) as Date,
      };
    });
  }

  private parseProductItems(value: unknown): PurchaseRequestProductItemView[] {
    return this.parseJsonArray(value).map((item) => {
      const p = item as Record<string, unknown>;
      return {
        id: String(p.id),
        budgetItem: {
          id: Number(p.budgetItemId),
          code: String(p.budgetItemCode),
          name: String(p.budgetItemName),
        },
        measurementUnit: {
          id: Number(p.measurementUnitId),
          name: String(p.measurementUnitName),
        },
        quantity: Number(p.quantity),
        description: String(p.description),
        estimatedUnitPrice: Number(p.estimatedUnitPrice),
        estimatedAmount: Number(p.estimatedAmount),
        finalAmount: Number(p.finalAmount),
      };
    });
  }

  private async findComparativeChartForUpdate(
    tx: Tx,
    purchaseRequestId: string,
  ): Promise<{ id: string; awarded_provider_id: number } | null> {
    const chartRows = await this.executeOn(
      tx,
      `SELECT id, awarded_provider_id
       FROM comparative_charts
       WHERE purchase_request_id = ?
       LIMIT 1
       FOR UPDATE`,
      [purchaseRequestId],
    );
    const chart = chartRows[0];
    if (!chart) {
      return null;
    }
    return {
      id: String(chart.id),
      awarded_provider_id: Number(chart.awarded_provider_id),
    };
  }

  private async applyComparativeChartAward(
    tx: Tx,
    purchaseRequestId: string,
    chart: { id: string; awarded_provider_id: number },
  ): Promise<FinalAward> {
    const providerRows = await this.executeOn(
      tx,
      `SELECT id, subtotal, iva, retention_iva, retention_isr, total
       FROM comparative_chart_providers
       WHERE comparative_chart_id = ? AND provider_id = ?
       LIMIT 1`,
      [chart.id, chart.awarded_provider_id],
    );
    const winnerCol = providerRows[0];
    if (!winnerCol) {
      throw new ComparativeChartRequiredError();
    }

    const quotedItems = await this.executeOn(
      tx,
      `SELECT product_item_id, total_cost
       FROM comparative_chart_items
       WHERE comparative_chart_provider_id = ?`,
      [winnerCol.id],
    );
    await this.assertAwardedQuoteComplete(
      tx,
      purchaseRequestId,
      quotedItems,
      Number(winnerCol.total),
    );
    for (const item of quotedItems) {
      await this.executeOn(
        tx,
        `UPDATE product_items
         SET final_amount = ?
         WHERE id = ? AND purchase_request_id = ?`,
        [
          item.total_cost === null ? 0 : roundMoney(Number(item.total_cost)),
          item.product_item_id,
          purchaseRequestId,
        ],
      );
    }

    return {
      awardedProviderId: chart.awarded_provider_id,
      finalSubtotal: roundMoney(Number(winnerCol.subtotal)),
      finalIva: roundMoney(Number(winnerCol.iva)),
      finalRetentionIva: roundMoney(Number(winnerCol.retention_iva)),
      finalRetentionIsr: roundMoney(Number(winnerCol.retention_isr)),
      finalTotal: roundMoney(Number(winnerCol.total)),
    };
  }

  // Sin todos los costos del ganador la orden de compra no se puede generar y la
  // solicitud se quedaría atorada en Revisa (CC-15, decisión 22-dic).
  private async assertAwardedQuoteComplete(
    tx: Tx,
    purchaseRequestId: string,
    quotedItems: Row[],
    winnerTotal: number,
  ): Promise<void> {
    const productRows = await this.executeOn(
      tx,
      `SELECT id FROM product_items WHERE purchase_request_id = ?`,
      [purchaseRequestId],
    );
    const quotedIds = new Set(
      quotedItems
        .filter((item) => item.total_cost !== null)
        .map((item) => String(item.product_item_id)),
    );
    const missingItems = productRows.filter(
      (row) => !quotedIds.has(String(row.id)),
    ).length;
    if (missingItems > 0 || roundMoney(winnerTotal) <= 0) {
      throw new AwardedQuoteIncompleteError(missingItems);
    }
  }

  private async assertNoStudyDocumentsLock(
    tx: Tx,
    purchaseRequestId: string,
  ): Promise<void> {
    const chartRows = await this.executeOn(
      tx,
      `SELECT id FROM comparative_charts WHERE purchase_request_id = ? LIMIT 1 FOR UPDATE`,
      [purchaseRequestId],
    );
    if (chartRows.length > 0) {
      throw new ComparativeChartLocksRequestError();
    }

    const annexRows = await this.executeOn(
      tx,
      `SELECT id FROM technical_annexes WHERE purchase_request_id = ? LIMIT 1 FOR UPDATE`,
      [purchaseRequestId],
    );
    if (annexRows.length > 0) {
      throw new TechnicalAnnexLocksRequestError();
    }
  }

  private async segmentAnnexItems(
    tx: Tx,
    params: {
      originalId: PurchaseRequestID;
      derivedFolio: string;
      movedIds: ReadonlySet<string>;
      originalKeepIds: ReadonlySet<string>;
      componentIdMap: ReadonlyMap<string, string>;
    },
  ): Promise<void> {
    const {
      originalId,
      derivedFolio,
      movedIds,
      originalKeepIds,
      componentIdMap,
    } = params;
    const rows = (await this.executeOn(
      tx,
      `SELECT tai.id, tai.technical_annex_id, tai.product_item_id, tai.request_component_id
       FROM technical_annex_items tai
       INNER JOIN technical_annexes ta ON ta.id = tai.technical_annex_id
       WHERE ta.purchase_request_id = ? AND tai.source_folio IS NULL
       FOR UPDATE`,
      [originalId],
    )) as Array<{
      id: string;
      technical_annex_id: string;
      product_item_id: string | null;
      request_component_id: string | null;
    }>;
    if (!rows.length) return;

    // Una partida puede tener varias distribuciones. Validar cada renglón
    // antes de marcar los trasladados, sin tocar los de otros anexos.
    const rowsByComponent = new Map<string, string[]>();
    for (const row of rows) {
      const componentId = row.request_component_id;
      if (!componentId) {
        throw new InvalidSegmentationError(ANNEX_DISTRIBUTION_REQUIRED);
      }
      const retained = originalKeepIds.has(componentId);
      if (!row.product_item_id || !movedIds.has(row.product_item_id)) {
        if (!retained) {
          throw new InvalidSegmentationError(ORIGINAL_DISTRIBUTION_REQUIRED);
        }
        continue;
      }

      const targetId = retained ? componentId : componentIdMap.get(componentId);
      if (!targetId) {
        throw new InvalidSegmentationError(ANNEX_DISTRIBUTION_REQUIRED);
      }
      const ids = rowsByComponent.get(targetId) ?? [];
      ids.push(row.id);
      rowsByComponent.set(targetId, ids);
    }

    const annexId = rows[0].technical_annex_id;
    for (const [componentId, ids] of rowsByComponent) {
      await this.executeOn(
        tx,
        `UPDATE technical_annex_items
         SET request_component_id = ?, source_folio = ?
         WHERE technical_annex_id = ? AND source_folio IS NULL
           AND id IN (${this.placeholders(ids)})`,
        [componentId, derivedFolio, annexId, ...ids],
      );
    }
  }

  private async copySegmentApprovals(
    tx: Tx,
    originalId: PurchaseRequestID,
    derivedId: PurchaseRequestID,
    componentIdMap: ReadonlyMap<string, string>,
  ): Promise<void> {
    const approvals = (await this.executeOn(
      tx,
      `SELECT h.id, h.request_component_id
       FROM purchase_request_history h
       WHERE h.purchase_request_id = ? AND h.decision = 'APROBADO'
         AND (
           (h.status_before = 'SOLICITADO' AND h.request_component_id IS NOT NULL)
           OR (h.status_before = 'APRUEBA_LIDER' AND h.status_after = 'AUTORIZA_SUFICIENCIA'
               AND h.request_component_id IS NULL)
         )
         AND NOT EXISTS (
           SELECT 1 FROM purchase_request_history r
           WHERE r.purchase_request_id = h.purchase_request_id
             AND r.decision = 'REENVIADO' AND r.created_at >= h.created_at
         )
       ORDER BY h.created_at`,
      [originalId],
    )) as Array<{ id: string; request_component_id: string | null }>;

    for (const approval of approvals) {
      const componentId = approval.request_component_id;
      const mappedId = componentId ? componentIdMap.get(componentId) : null;
      if (componentId && !mappedId) continue;

      // Copiar en MariaDB conserva los microsegundos de la decisión original.
      await this.executeOn(
        tx,
        `INSERT INTO purchase_request_history
           (purchase_request_id, request_component_id, status_before, status_after,
            decision, user_id, signer_name, justification, created_at)
         SELECT ?, ?, status_before, status_after, decision, user_id,
                signer_name, justification, created_at
         FROM purchase_request_history WHERE id = ?`,
        [derivedId, mappedId, approval.id],
      );
    }
  }

  private resolveSegmentComponents(
    componentRows: DatabaseRequestComponentRow[],
    provided: SegmentComponentAllocationInput[] | undefined,
    targetTotal: number,
    label: string,
  ): { row: DatabaseRequestComponentRow; estimatedAmount: number }[] {
    const byId = new Map(componentRows.map((row) => [row.id, row]));

    if (componentRows.length === 1) {
      const onlyRow = componentRows[0];
      if (provided && provided.length > 0) {
        if (
          provided.length !== 1 ||
          provided[0].requestComponentId !== onlyRow.id
        ) {
          throw new InvalidSegmentationError(
            `las distribuciones indicadas para ${label} no coinciden con la solicitud.`,
          );
        }
        const rawAmount = provided[0].estimatedAmount;
        if (rawAmount !== undefined && roundMoney(rawAmount) !== targetTotal) {
          throw new InvalidSegmentationError(
            `el importe estimado de ${label} debe coincidir con sus productos (${formatMoney(targetTotal)}).`,
          );
        }
      }
      return [{ row: onlyRow, estimatedAmount: targetTotal }];
    }

    if (!provided || provided.length === 0) {
      throw new InvalidSegmentationError(
        `debes seleccionar al menos 1 distribución para ${label}.`,
      );
    }

    const seen = new Set<string>();
    const rows: {
      row: DatabaseRequestComponentRow;
      rawAmount: number | undefined;
    }[] = [];
    for (const entry of provided) {
      if (seen.has(entry.requestComponentId)) {
        throw new InvalidSegmentationError(
          `no se permiten distribuciones duplicadas en ${label}.`,
        );
      }
      const row = byId.get(entry.requestComponentId);
      if (!row) {
        throw new InvalidSegmentationError(
          `la distribución '${entry.requestComponentId}' no pertenece a esta solicitud.`,
        );
      }
      seen.add(entry.requestComponentId);
      rows.push({ row, rawAmount: entry.estimatedAmount });
    }

    if (rows.length === 1) {
      const [{ row, rawAmount }] = rows;
      if (rawAmount !== undefined && roundMoney(rawAmount) !== targetTotal) {
        throw new InvalidSegmentationError(
          `el importe estimado de ${label} debe coincidir con sus productos (${formatMoney(targetTotal)}).`,
        );
      }
      return [{ row, estimatedAmount: targetTotal }];
    }

    const allocations: {
      row: DatabaseRequestComponentRow;
      estimatedAmount: number;
    }[] = [];
    let sum = 0;
    for (const { row, rawAmount } of rows) {
      if (
        rawAmount === undefined ||
        !Number.isFinite(rawAmount) ||
        roundMoney(rawAmount) <= 0
      ) {
        throw new InvalidSegmentationError(
          `cada distribución de ${label} debe tener un importe estimado mayor a $0.00.`,
        );
      }
      const estimatedAmount = roundMoney(rawAmount);
      sum = sumMoney([sum, estimatedAmount]);
      allocations.push({ row, estimatedAmount });
    }

    if (sum !== targetTotal) {
      throw new InvalidSegmentationError(
        `la suma de los importes estimados de ${label} (${formatMoney(sum)}) no coincide con el total de sus productos (${formatMoney(targetTotal)}).`,
      );
    }

    return allocations;
  }

  private async splitComparativeChartOnSegment(
    tx: Tx,
    params: {
      originalId: string;
      derivedId: string;
      userId: string;
      movedIds: string[];
    },
  ): Promise<void> {
    const { originalId, derivedId, userId, movedIds } = params;
    const chartRows = await this.executeOn(
      tx,
      `SELECT id, chart_date, awarded_provider_id, highest_score,
              awarded_justification, delivery_date
       FROM comparative_charts
       WHERE purchase_request_id = ?
       LIMIT 1
       FOR UPDATE`,
      [originalId],
    );
    const chart = chartRows[0];
    if (!chart) return;

    const chartId = String(chart.id);
    const colRows = await this.executeOn(
      tx,
      `SELECT id, provider_id, position, total_score
       FROM comparative_chart_providers
       WHERE comparative_chart_id = ?
       ORDER BY position ASC
       FOR UPDATE`,
      [chartId],
    );

    const insertedChart = await this.executeOn(
      tx,
      `INSERT INTO comparative_charts
         (purchase_request_id, chart_date, awarded_provider_id, highest_score,
          awarded_justification, delivery_date, created_by, updated_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       RETURNING id`,
      [
        derivedId,
        chart.chart_date,
        chart.awarded_provider_id,
        chart.highest_score,
        chart.awarded_justification ?? null,
        chart.delivery_date ?? null,
        userId,
        userId,
      ],
    );
    const derivedChartId = String(insertedChart[0]?.id ?? '');
    if (!derivedChartId) {
      throw new PurchaseRequestNotCreatedError();
    }

    const movedPlaceholders = this.placeholders(movedIds);
    for (const col of colRows) {
      const colId = String(col.id);
      const insertedCol = await this.executeOn(
        tx,
        `INSERT INTO comparative_chart_providers
           (comparative_chart_id, provider_id, position, subtotal, iva,
            retention_iva, retention_isr, total, total_score)
         VALUES (?, ?, ?, 0.00, 0.00, 0.00, 0.00, 0.00, ?)
         RETURNING id`,
        [derivedChartId, col.provider_id, col.position, col.total_score],
      );
      const newColId = String(insertedCol[0]?.id ?? '');
      if (!newColId) {
        throw new PurchaseRequestNotCreatedError();
      }

      await this.executeOn(
        tx,
        `INSERT INTO comparative_chart_evaluations
           (comparative_chart_provider_id, criterion, score, observation)
         SELECT ?, criterion, score, observation
         FROM comparative_chart_evaluations
         WHERE comparative_chart_provider_id = ?`,
        [newColId, colId],
      );

      await this.executeOn(
        tx,
        `UPDATE comparative_chart_items
         SET comparative_chart_provider_id = ?
         WHERE comparative_chart_provider_id = ?
           AND product_item_id IN (${movedPlaceholders})`,
        [newColId, colId, ...movedIds],
      );

      for (const providerColId of [colId, newColId]) {
        const sumRows = await this.executeOn(
          tx,
          `SELECT COALESCE(SUM(total_cost), 0) AS subtotal
           FROM comparative_chart_items
           WHERE comparative_chart_provider_id = ?`,
          [providerColId],
        );
        const subtotal = roundMoney(Number(sumRows[0]?.subtotal ?? 0));
        await this.executeOn(
          tx,
          `UPDATE comparative_chart_providers
           SET subtotal = ?, iva = 0.00, retention_iva = 0.00,
               retention_isr = 0.00, total = ?
           WHERE id = ?`,
          [subtotal, subtotal, providerColId],
        );
      }
    }

    await this.executeOn(
      tx,
      `UPDATE comparative_charts SET updated_by = ? WHERE id = ?`,
      [userId, chartId],
    );
  }

  protected toDomain(row: DatabasePurchaseRequestRow): PurchaseRequest {
    return PurchaseRequest.rehydrate(this.toDomainProps(row));
  }

  private toDomainProps(row: DatabasePurchaseRequestRow): PurchaseRequestProps {
    return {
      id: row.id,
      parentRequestId: row.parent_request_id ?? null,
      requestNumber: Number(row.request_number),
      segmentNumber: Number(row.segment_number ?? 0),
      folio: row.folio,
      requestedBy: row.requested_by,
      status: row.status,
      purchaseType: row.purchase_type ?? undefined,
      awardedProviderId: row.awarded_provider_id
        ? Number(row.awarded_provider_id)
        : null,
      isoIds: this.parseIds(row.iso_ids),
      justification: row.justification,
      totalAmountEstimated: Number(row.total_amount_estimated),
      finalSubtotal: Number(row.final_subtotal ?? 0),
      finalIva: Number(row.final_iva ?? 0),
      finalRetentionIva: Number(row.final_retention_iva ?? 0),
      finalRetentionIsr: Number(row.final_retention_isr ?? 0),
      totalAmountFinal: Number(row.total_amount_final),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }
}
