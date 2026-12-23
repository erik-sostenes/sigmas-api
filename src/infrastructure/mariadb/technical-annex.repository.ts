import { Inject, Injectable } from '@nestjs/common';
import type { Pool } from 'mariadb';
import { MARIADB_POOL } from './mariadb.connection';
import { MariaDBRepository, type Tx } from './mariadb.repository';
import {
  INBOX_STAGES,
  REVIEW_VISIBLE_STATUSES,
} from '../../business/purchase-request.stages';
import type {
  PurchaseType,
  RequestStatus,
} from '../../business/purchase-request.model';
import {
  PurchaseRequestRepositoryI,
  type InboxSummary,
  type StatusGroup,
  type StatusGroupCondition,
} from '../../business/purchase-request.ports';
import {
  TECHNICAL_ANNEX_PURCHASE_TYPES,
  formatResourceScheduleMonth,
  validateAndComputeTechnicalAnnex,
  type ComputedTechnicalAnnex,
  type TechnicalAnnexHeaderInput,
} from '../../business/technical-annex.model';
import {
  TechnicalAnnexAlreadyExistsError,
  TechnicalAnnexNotFoundError,
  TechnicalAnnexReadOnlyError,
  TechnicalAnnexRequestInvalidError,
} from '../../business/technical-annex.errors';
import { roundMoney } from '../../business/money';
import {
  TechnicalAnnexRepositoryI,
  type ConsolidatedTechnicalAnnexView,
  type ListTechnicalAnnexesRepoQuery,
  type PaginatedTechnicalAnnexes,
  type SaveTechnicalAnnexInput,
  type TechnicalAnnexDetailView,
  type TechnicalAnnexItemView,
  type TechnicalAnnexPreviewRow,
  type TechnicalAnnexSummaryItem,
  type UpdateTechnicalAnnexInput,
} from '../../business/technical-annex.ports';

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

type AnnexRow = {
  id: string;
  purchase_request_id: string;
  educational_program: string | null;
  project_code: string | null;
  project_name: string | null;
  resource_schedule_month: string | null;
  subtotal: string | number;
  iva: string | number;
  total: string | number;
  created_by: string;
  updated_by: string;
  created_at: Date;
  updated_at: Date;
};

type AnnexItemRow = {
  id: string;
  product_item_id: string | null;
  request_component_id: string | null;
  position: number;
  budget_item_code: string;
  quantity: string | number;
  measurement_unit_name: string;
  technical_specifications: string;
  unit_price: string | number;
  amount: string | number;
  component_code: string;
  activity_code: string;
  administrative_unit_code: string;
  funding_source_code: string;
  funding_source_name: string;
  source_folio: string | null;
};

@Injectable()
export class TechnicalAnnexRepository
  extends MariaDBRepository<TechnicalAnnexDetailView>
  implements TechnicalAnnexRepositoryI
{
  constructor(
    @Inject(MARIADB_POOL) pool: Pool,
    private readonly purchaseRequestRepository: PurchaseRequestRepositoryI,
  ) {
    super(pool);
  }

  protected toDomain(): TechnicalAnnexDetailView {
    throw new Error('Use findById para cargar TechnicalAnnexDetailView.');
  }

  async list(
    query: ListTechnicalAnnexesRepoQuery,
  ): Promise<PaginatedTechnicalAnnexes> {
    const groups = Object.entries(query.stages) as [
      StatusGroup,
      StatusGroupCondition,
    ][];

    const summarySelects: string[] = [];
    const summaryParams: unknown[] = [];
    const whens: string[] = [];
    const whenParams: unknown[] = [];

    for (const [name, condition] of groups) {
      const sql = `pr.status IN (${this.placeholders([...condition.statuses])})`;
      summarySelects.push(
        `SUM(CASE WHEN ${sql} THEN 1 ELSE 0 END) AS \`${name}\``,
      );
      summaryParams.push(...condition.statuses);
      whens.push(`WHEN ${sql} THEN '${name}'`);
      whenParams.push(...condition.statuses);
    }

    const periodConditions: string[] = [];
    const periodParams: unknown[] = [];
    if (query.startDate && query.endDate) {
      periodConditions.push(
        'COALESCE(parent.created_at, pr.created_at) >= TIMESTAMP(?)',
        'COALESCE(parent.created_at, pr.created_at) < TIMESTAMP(DATE_ADD(?, INTERVAL 1 DAY))',
      );
      periodParams.push(query.startDate, query.endDate);
    }

    const summaryWhereSql =
      periodConditions.length > 0
        ? `WHERE ${periodConditions.join(' AND ')}`
        : '';

    const summaryRows = await this.execute(
      `SELECT COUNT(*) AS total, ${summarySelects.join(', ')}
       FROM technical_annexes ta
       INNER JOIN purchase_requests pr ON pr.id = ta.purchase_request_id
       LEFT JOIN purchase_requests parent ON parent.id = pr.parent_request_id
       ${summaryWhereSql}`,
      [...summaryParams, ...periodParams],
    );

    const summaryRow = summaryRows[0] ?? {};
    const summary: InboxSummary = {
      total: Number(summaryRow.total ?? 0),
      byGroup: Object.fromEntries(
        groups.map(([name]) => [name, Number(summaryRow[name] ?? 0)]),
      ) as Record<StatusGroup, number>,
    };

    const conditions: string[] = ['1 = 1', ...periodConditions];
    const params: unknown[] = [...periodParams];

    if (query.status) {
      conditions.push('pr.status = ?');
      params.push(query.status);
    }

    if (query.statusGroup && query.statusGroup.statuses.length > 0) {
      conditions.push(
        `pr.status IN (${this.placeholders([...query.statusGroup.statuses])})`,
      );
      params.push(...query.statusGroup.statuses);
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
       FROM technical_annexes ta
       INNER JOIN purchase_requests pr ON pr.id = ta.purchase_request_id
       LEFT JOIN purchase_requests parent ON parent.id = pr.parent_request_id
       WHERE ${whereSql}`,
      params,
    );

    const total = Number(countRows[0]?.total ?? 0);
    const totalPages = total === 0 ? 0 : Math.ceil(total / query.limit);
    const offset = (query.page - 1) * query.limit;

    const rows = await this.execute(
      `SELECT ta.id, ta.purchase_request_id,
              ta.educational_program, ta.project_code, ta.project_name, ta.resource_schedule_month,
              ta.subtotal, ta.iva, ta.total,
              ta.created_at, ta.updated_at,
              pr.request_number, pr.segment_number, pr.folio, pr.purchase_type, pr.status AS request_status,
              CASE ${whens.join(' ')} ELSE 'en_proceso' END AS status_group,
              (SELECT COUNT(*) FROM technical_annex_items tai WHERE tai.technical_annex_id = ta.id) AS items_count,
              u.id AS requester_id, u.title AS requester_title,
              u.first_name AS requester_first_name, u.last_name AS requester_last_name,
              u.email AS requester_email,
              d.id AS department_id, d.name AS department_name
       FROM technical_annexes ta
       INNER JOIN purchase_requests pr ON pr.id = ta.purchase_request_id
       LEFT JOIN purchase_requests parent ON parent.id = pr.parent_request_id
       INNER JOIN users u ON u.id = pr.requested_by
       INNER JOIN departments d ON d.id = COALESCE(pr.department_id, u.department_id)
       WHERE ${whereSql}
       ORDER BY ta.updated_at DESC, pr.request_year DESC, pr.request_number DESC
       LIMIT ? OFFSET ?`,
      [...whenParams, ...params, query.limit, offset],
    );

    const data: TechnicalAnnexSummaryItem[] = rows.map((row) => {
      const resourceScheduleMonth =
        typeof row.resource_schedule_month === 'string'
          ? row.resource_schedule_month
          : null;

      return {
        id: String(row.id),
        purchaseRequestId: String(row.purchase_request_id),
        requestNumber: Number(row.request_number),
        segmentNumber: Number(row.segment_number ?? 0),
        folio: String(row.folio),
        purchaseType: row.purchase_type as PurchaseType,
        requestStatus: row.request_status as RequestStatus,
        statusGroup: row.status_group as StatusGroup,
        educationalProgram:
          typeof row.educational_program === 'string'
            ? row.educational_program
            : null,
        projectCode:
          typeof row.project_code === 'string' ? row.project_code : null,
        projectName:
          typeof row.project_name === 'string' ? row.project_name : null,
        resourceScheduleMonth,
        resourceScheduleMonthLabel: formatResourceScheduleMonth(
          resourceScheduleMonth,
        ),
        subtotal: Number(row.subtotal ?? 0),
        iva: Number(row.iva ?? 0),
        total: Number(row.total ?? 0),
        itemsCount: Number(row.items_count ?? 0),
        requester: {
          id: String(row.requester_id),
          title:
            typeof row.requester_title === 'string'
              ? row.requester_title
              : null,
          firstName: String(row.requester_first_name),
          lastName: String(row.requester_last_name),
          email: String(row.requester_email),
          department: {
            id: Number(row.department_id),
            name: String(row.department_name),
          },
        },
        createdAt: row.created_at as Date,
        updatedAt: row.updated_at as Date,
      };
    });

    return {
      data,
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages,
      },
      summary,
    };
  }

  async findById(
    id: string,
    viewerId: string,
    inbox: 'resources' | 'review' = 'resources',
  ): Promise<TechnicalAnnexDetailView | null> {
    const annexRows = (await this.execute(
      `SELECT id, purchase_request_id,
              educational_program, project_code, project_name, resource_schedule_month,
              subtotal, iva, total,
              created_by, updated_by, created_at, updated_at
       FROM technical_annexes
       WHERE id = ?
       LIMIT 1`,
      [id],
    )) as AnnexRow[];

    const annex = annexRows[0];
    if (!annex) return null;

    const request = await this.purchaseRequestRepository.findInboxItem({
      id: annex.purchase_request_id,
      viewerId,
      visibility: {
        kind: 'statuses',
        statuses:
          inbox === 'review'
            ? REVIEW_VISIBLE_STATUSES
            : RESOURCES_VISIBLE_STATUSES,
      },
      stages: inbox === 'review' ? INBOX_STAGES.review : INBOX_STAGES.resources,
    });
    if (!request) return null;

    const itemRows = (await this.execute(
      `SELECT tai.id, tai.product_item_id, tai.request_component_id, tai.position,
              tai.budget_item_code, tai.quantity, tai.measurement_unit_name,
              tai.technical_specifications, tai.unit_price, tai.amount,
              tai.component_code, tai.activity_code, tai.administrative_unit_code,
              tai.funding_source_code, tai.funding_source_name,
              tai.source_folio
       FROM technical_annex_items tai
       WHERE tai.technical_annex_id = ?
       ORDER BY tai.position ASC, tai.id ASC`,
      [id],
    )) as AnnexItemRow[];

    const items: TechnicalAnnexItemView[] = itemRows.map((row) => ({
      id: String(row.id),
      productItemId: row.product_item_id ? String(row.product_item_id) : null,
      requestComponentId: row.request_component_id
        ? String(row.request_component_id)
        : null,
      position: Number(row.position),
      budgetItemCode: String(row.budget_item_code),
      quantity: Number(row.quantity),
      measurementUnitName: String(row.measurement_unit_name),
      componentCode: String(row.component_code),
      activityCode: String(row.activity_code),
      fundingSourceName: String(row.funding_source_name),
      sourceFolio: row.source_folio ? String(row.source_folio) : null,
      technicalSpecifications: String(row.technical_specifications),
      unitPrice: Number(row.unit_price),
      amount: Number(row.amount),
    }));

    const resourceScheduleMonth = annex.resource_schedule_month ?? null;
    const resourceScheduleMonthLabel = formatResourceScheduleMonth(
      resourceScheduleMonth,
    );
    const educationalProgram = annex.educational_program ?? null;
    const projectCode = annex.project_code ?? null;
    const projectName = annex.project_name ?? null;

    const requesterFullName =
      `${request.requester.firstName} ${request.requester.lastName}`.trim();

    const previewRows: TechnicalAnnexPreviewRow[] = [...itemRows]
      .sort((a, b) => {
        const compCmp = String(a.component_code).localeCompare(
          String(b.component_code),
          'es',
          { numeric: true },
        );
        if (compCmp !== 0) return compCmp;
        const actCmp = String(a.activity_code).localeCompare(
          String(b.activity_code),
          'es',
          { numeric: true },
        );
        if (actCmp !== 0) return actCmp;
        const fundCmp = String(a.funding_source_code).localeCompare(
          String(b.funding_source_code),
          'es',
          { numeric: true },
        );
        if (fundCmp !== 0) return fundCmp;
        return Number(a.position) - Number(b.position);
      })
      .map((row) => {
        const movedFolio = row.source_folio ? String(row.source_folio) : null;
        const specs = movedFolio
          ? `${String(row.technical_specifications)} (${movedFolio})`
          : String(row.technical_specifications);
        return {
          componentCode: String(row.component_code),
          activityCode: String(row.activity_code),
          administrativeUnitCode: String(row.administrative_unit_code),
          fundingSourceName: String(row.funding_source_name),
          budgetItemCode: String(row.budget_item_code),
          quantity: Number(row.quantity),
          measurementUnitName: String(row.measurement_unit_name),
          technicalSpecifications: specs,
          unitPrice: Number(row.unit_price),
          amount: Number(row.amount),
          requesterFullName,
          educationalProgram: educationalProgram ?? '',
          projectCode: projectCode ?? '',
          projectName: projectName ?? '',
          resourceScheduleMonthLabel,
        };
      });

    return {
      id: annex.id,
      purchaseRequestId: annex.purchase_request_id,
      educationalProgram,
      projectCode,
      projectName,
      resourceScheduleMonth,
      resourceScheduleMonthLabel,
      subtotal: Number(annex.subtotal ?? 0),
      iva: Number(annex.iva ?? 0),
      total: Number(annex.total ?? 0),
      createdBy: annex.created_by,
      updatedBy: annex.updated_by,
      createdAt: annex.created_at,
      updatedAt: annex.updated_at,
      request,
      items,
      previewRows,
    };
  }

  async findConsolidatedByIds(
    ids: string[],
    viewerId: string,
  ): Promise<ConsolidatedTechnicalAnnexView> {
    // Mismo orden que las bandejas: año y folio descendentes, subfolios ascendentes.
    const ordered = await this.execute(
      `SELECT ta.id
       FROM technical_annexes ta
       INNER JOIN purchase_requests pr ON pr.id = ta.purchase_request_id
       WHERE ta.id IN (${this.placeholders(ids)})
       ORDER BY pr.request_year DESC, pr.request_number DESC, pr.segment_number ASC`,
      ids,
    );

    const loaded: TechnicalAnnexDetailView[] = [];
    for (const { id } of ordered) {
      const annex = await this.findById(id, viewerId, 'resources');
      if (annex) loaded.push(annex);
    }

    const previewRows: TechnicalAnnexPreviewRow[] = [];
    let subtotal = 0;
    let iva = 0;
    let total = 0;

    for (const annex of loaded) {
      previewRows.push(...annex.previewRows);
      subtotal += annex.subtotal;
      iva += annex.iva;
      total += annex.total;
    }

    return {
      ids: loaded.map((annex) => annex.id),
      folios: loaded.map((annex) => annex.request.folio),
      previewRows,
      subtotal: roundMoney(subtotal),
      iva: roundMoney(iva),
      total: roundMoney(total),
    };
  }

  async createWithLock(
    viewerId: string,
    input: SaveTechnicalAnnexInput,
  ): Promise<string> {
    return this.withTransaction(async (tx) => {
      const requestRows = await this.executeOn(
        tx,
        `SELECT id, status, purchase_type
         FROM purchase_requests
         WHERE id = ?
         FOR UPDATE`,
        [input.purchaseRequestId],
      );
      const req = requestRows[0];
      if (
        !req ||
        !RESOURCES_VISIBLE_STATUSES.includes(req.status as RequestStatus)
      ) {
        throw new TechnicalAnnexRequestInvalidError(
          `La solicitud '${input.purchaseRequestId}' no existe o aún no está disponible para Recursos Materiales.`,
        );
      }
      if (req.status !== 'EN_REVISION_RECURSOS') {
        throw new TechnicalAnnexReadOnlyError(String(req.status));
      }
      if (
        !req.purchase_type ||
        !TECHNICAL_ANNEX_PURCHASE_TYPES.includes(
          req.purchase_type as PurchaseType,
        )
      ) {
        throw new TechnicalAnnexRequestInvalidError(
          'Esta modalidad de compra no utiliza Anexo Técnico.',
        );
      }

      const existing = await this.executeOn(
        tx,
        `SELECT id FROM technical_annexes WHERE purchase_request_id = ? LIMIT 1 FOR UPDATE`,
        [input.purchaseRequestId],
      );
      if (existing.length > 0) {
        throw new TechnicalAnnexAlreadyExistsError();
      }

      const distributionRowIds = await this.loadDistributionRowIds(
        tx,
        input.purchaseRequestId,
      );
      const computed = await this.loadComputedAnnexForRequest(
        tx,
        input.purchaseRequestId,
        distributionRowIds,
        input,
      );

      const inserted = await this.executeOn(
        tx,
        `INSERT INTO technical_annexes
           (purchase_request_id, educational_program, project_code,
            project_name, resource_schedule_month, subtotal, iva, total,
            created_by, updated_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         RETURNING id`,
        [
          input.purchaseRequestId,
          computed.educationalProgram,
          computed.projectCode,
          computed.projectName,
          computed.resourceScheduleMonth,
          computed.subtotal,
          computed.iva,
          computed.total,
          viewerId,
          viewerId,
        ],
      );

      const annexId = String(inserted[0].id);
      await this.insertItems(
        tx,
        annexId,
        input.purchaseRequestId,
        computed.items,
      );

      return annexId;
    });
  }

  async updateWithLock(
    id: string,
    viewerId: string,
    input: UpdateTechnicalAnnexInput,
  ): Promise<void> {
    await this.withTransaction(async (tx) => {
      const rows = await this.executeOn(
        tx,
        `SELECT ta.id, ta.purchase_request_id, pr.status
         FROM technical_annexes ta
         INNER JOIN purchase_requests pr ON pr.id = ta.purchase_request_id
         WHERE ta.id = ?
         FOR UPDATE`,
        [id],
      );
      const current = rows[0];
      if (!current) {
        throw new TechnicalAnnexNotFoundError(id);
      }
      if (current.status !== 'EN_REVISION_RECURSOS') {
        throw new TechnicalAnnexReadOnlyError(String(current.status));
      }

      const purchaseRequestId = String(current.purchase_request_id);
      const distributionRowIds = await this.loadDistributionRowIds(
        tx,
        purchaseRequestId,
      );
      const computed = await this.loadComputedAnnexForRequest(
        tx,
        purchaseRequestId,
        distributionRowIds,
        input,
      );

      // Solo reemplaza partidas que siguen en el folio original; las movidas a
      // subfolios (source_folio IS NOT NULL) conservan intacto su snapshot.
      await this.executeOn(
        tx,
        `DELETE FROM technical_annex_items
         WHERE technical_annex_id = ? AND source_folio IS NULL`,
        [id],
      );

      await this.executeOn(
        tx,
        `UPDATE technical_annexes
         SET educational_program = ?,
             project_code = ?,
             project_name = ?,
             resource_schedule_month = ?,
             subtotal = ?,
             iva = ?,
             total = ?,
             updated_by = ?
         WHERE id = ?`,
        [
          computed.educationalProgram,
          computed.projectCode,
          computed.projectName,
          computed.resourceScheduleMonth,
          computed.subtotal,
          computed.iva,
          computed.total,
          viewerId,
          id,
        ],
      );

      await this.insertItems(tx, id, purchaseRequestId, computed.items);
    });
  }

  async deleteWithLock(id: string): Promise<void> {
    await this.withTransaction(async (tx) => {
      const rows = await this.executeOn(
        tx,
        `SELECT ta.id, pr.status
         FROM technical_annexes ta
         INNER JOIN purchase_requests pr ON pr.id = ta.purchase_request_id
         WHERE ta.id = ?
         FOR UPDATE`,
        [id],
      );
      const current = rows[0];
      if (!current) {
        throw new TechnicalAnnexNotFoundError(id);
      }
      if (current.status !== 'EN_REVISION_RECURSOS') {
        throw new TechnicalAnnexReadOnlyError(String(current.status));
      }

      await this.executeOn(tx, `DELETE FROM technical_annexes WHERE id = ?`, [
        id,
      ]);
    });
  }

  private async loadDistributionRowIds(
    tx: Tx,
    purchaseRequestId: string,
  ): Promise<string[]> {
    const rows = await this.executeOn(
      tx,
      `SELECT id
       FROM request_components
       WHERE purchase_request_id = ?`,
      [purchaseRequestId],
    );
    if (rows.length === 0) {
      throw new TechnicalAnnexRequestInvalidError(
        'La solicitud no tiene fila de distribución presupuestal para generar el anexo técnico.',
      );
    }
    return rows.map((row) => String(row.id));
  }

  private async loadComputedAnnexForRequest(
    tx: Tx,
    purchaseRequestId: string,
    distributionRowIds: string[],
    headerInput: TechnicalAnnexHeaderInput,
  ): Promise<ComputedTechnicalAnnex> {
    const productRows = await this.executeOn(
      tx,
      `SELECT id, estimated_unit_price, description, estimated_amount
       FROM product_items
       WHERE purchase_request_id = ?
       ORDER BY position ASC`,
      [purchaseRequestId],
    );

    return validateAndComputeTechnicalAnnex(
      headerInput,
      productRows.map((p) => ({
        id: String(p.id),
        estimatedUnitPrice: Number(p.estimated_unit_price),
        description: String(p.description),
        estimatedAmount: Number(p.estimated_amount),
      })),
      distributionRowIds,
    );
  }

  private async insertItems(
    tx: Tx,
    annexId: string,
    purchaseRequestId: string,
    items: ComputedTechnicalAnnex['items'],
  ): Promise<void> {
    const productRows = await this.executeOn(
      tx,
      `SELECT pi.id, pi.position, bi.code AS budget_item_code,
              pi.quantity, mu.name AS measurement_unit_name
       FROM product_items pi
       INNER JOIN budget_items bi ON bi.id = pi.budget_item_id
       INNER JOIN measurement_units mu ON mu.id = pi.measurement_unit_id
       WHERE pi.purchase_request_id = ?`,
      [purchaseRequestId],
    );
    const productMeta = new Map(
      productRows.map((p) => [
        String(p.id),
        {
          position: Number(p.position),
          budgetItemCode: String(p.budget_item_code),
          quantity: Number(p.quantity),
          measurementUnitName: String(p.measurement_unit_name),
        },
      ]),
    );

    const componentRows = await this.executeOn(
      tx,
      `SELECT rc.id, c.code AS component_code, a.code AS activity_code,
              au.code AS administrative_unit_code,
              fs.code AS funding_source_code, fs.name AS funding_source_name
       FROM request_components rc
       INNER JOIN components c ON c.id = rc.component_id
       INNER JOIN activities a ON a.id = rc.activity_id
       INNER JOIN administrative_units au ON au.id = c.administrative_unit_id
       INNER JOIN funding_sources fs ON fs.id = rc.funding_source_id
       WHERE rc.purchase_request_id = ?`,
      [purchaseRequestId],
    );
    const componentMeta = new Map(
      componentRows.map((c) => [
        String(c.id),
        {
          componentCode: String(c.component_code),
          activityCode: String(c.activity_code),
          administrativeUnitCode: String(c.administrative_unit_code),
          fundingSourceCode: String(c.funding_source_code),
          fundingSourceName: String(c.funding_source_name),
        },
      ]),
    );

    for (const item of items) {
      const product = productMeta.get(item.productItemId);
      const component = componentMeta.get(item.requestComponentId);
      if (!product || !component) {
        throw new TechnicalAnnexRequestInvalidError(
          'No se pudieron recuperar los datos de una partida o distribución para guardar el anexo técnico.',
        );
      }
      await this.executeOn(
        tx,
        `INSERT INTO technical_annex_items
           (technical_annex_id, product_item_id, request_component_id,
            position, budget_item_code, quantity, measurement_unit_name,
            component_code, activity_code, administrative_unit_code,
            funding_source_code, funding_source_name, source_folio,
            technical_specifications, unit_price, amount)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?)`,
        [
          annexId,
          item.productItemId,
          item.requestComponentId,
          product.position,
          product.budgetItemCode,
          product.quantity,
          product.measurementUnitName,
          component.componentCode,
          component.activityCode,
          component.administrativeUnitCode,
          component.fundingSourceCode,
          component.fundingSourceName,
          item.technicalSpecifications,
          item.unitPrice,
          item.amount,
        ],
      );
    }
  }
}
