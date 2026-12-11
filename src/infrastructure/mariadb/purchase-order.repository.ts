import { Inject, Injectable } from '@nestjs/common';
import type { Pool } from 'mariadb';
import { MARIADB_POOL } from './mariadb.connection';
import { MariaDBRepository, type Row, type Tx } from './mariadb.repository';
import { amountInWords } from '../../business/amount-in-words';
import type { PurchaseType } from '../../business/purchase-request.model';
import {
  computePurchaseOrder,
  resolvePriceSource,
  type PurchaseOrderPriceSource,
} from '../../business/purchase-order.model';
import { assertOrderable } from '../../business/purchase-order.logic';
import { PurchaseOrderAlreadyExistsError } from '../../business/purchase-order.errors';
import {
  PurchaseOrderRepositoryI,
  type CreatePurchaseOrderInput,
  type PurchaseOrderProvider,
  type PurchaseOrderRequestData,
  type PurchaseOrderView,
} from '../../business/purchase-order.ports';

type RunQuery = (sql: string, params: unknown[]) => Promise<Row[]>;

const ORDER_COLUMNS = `
  id, purchase_request_id, procedure_number,
  DATE_FORMAT(order_date, '%Y-%m-%d') AS order_date,
  provider_id, provider_name, provider_rfc, provider_address,
  provider_phone, provider_email, delivery_address,
  DATE_FORMAT(delivery_date, '%Y-%m-%d') AS delivery_date,
  subtotal, iva, retention_iva, retention_isr, total, created_at`;

// tax_address es JSON; se muestra como una sola línea de texto.
function formatTaxAddress(raw: unknown): string | null {
  if (raw === null || raw === undefined || raw === '') return null;
  let value: unknown = raw;
  if (typeof raw === 'string') {
    try {
      value = JSON.parse(raw);
    } catch {
      return raw;
    }
  }
  if (value && typeof value === 'object') {
    const text = Object.values(value as Record<string, unknown>)
      .filter((part) => part !== null && String(part).trim() !== '')
      .join(', ');
    return text || null;
  }
  return String(value);
}

function suggestedPrice(
  row: Row,
  priceSource: PurchaseOrderPriceSource,
): number | null {
  const column = {
    COMPARATIVE_CHART: row.chart_unit_price,
    TECHNICAL_ANNEX: row.annex_unit_price,
    CAPTURED: null,
  }[priceSource];
  return column === null || column === undefined ? null : Number(column);
}

@Injectable()
export class PurchaseOrderRepository
  extends MariaDBRepository<PurchaseOrderView>
  implements PurchaseOrderRepositoryI
{
  constructor(@Inject(MARIADB_POOL) pool: Pool) {
    super(pool);
  }

  protected toDomain(row: Row): PurchaseOrderView {
    const total = Number(row.total);
    return {
      id: String(row.id),
      purchaseRequestId: String(row.purchase_request_id),
      orderDate: String(row.order_date),
      procedureNumber: String(row.procedure_number),
      provider: {
        id: Number(row.provider_id),
        name: String(row.provider_name),
        rfc: String(row.provider_rfc),
        address: row.provider_address ?? null,
        phone: row.provider_phone ?? null,
        email: row.provider_email ?? null,
      },
      deliveryAddress: String(row.delivery_address),
      deliveryDate: String(row.delivery_date),
      lines: [],
      subtotal: Number(row.subtotal),
      iva: Number(row.iva),
      retentionIva: Number(row.retention_iva),
      retentionIsr: Number(row.retention_isr),
      total,
      amountInWords: amountInWords(total),
      createdAt: row.created_at as Date,
    };
  }

  async findById(id: string): Promise<PurchaseOrderView | null> {
    return await this.withLines(
      await this.searchOne(
        `SELECT ${ORDER_COLUMNS} FROM purchase_orders WHERE id = ?`,
        [id],
      ),
    );
  }

  async findByRequestId(
    purchaseRequestId: string,
  ): Promise<PurchaseOrderView | null> {
    return await this.withLines(
      await this.searchOne(
        `SELECT ${ORDER_COLUMNS} FROM purchase_orders WHERE purchase_request_id = ?`,
        [purchaseRequestId],
      ),
    );
  }

  async findRequestData(
    purchaseRequestId: string,
  ): Promise<PurchaseOrderRequestData | null> {
    return await this.loadRequestData(
      (sql, params) => this.execute(sql, params),
      purchaseRequestId,
    );
  }

  async findLastDeliveryAddress(): Promise<string | null> {
    const rows = await this.execute(
      `SELECT delivery_address FROM purchase_orders
       ORDER BY created_at DESC LIMIT 1`,
    );
    return rows[0] ? String(rows[0].delivery_address) : null;
  }

  async createWithLock(
    viewerId: string,
    input: CreatePurchaseOrderInput,
  ): Promise<string> {
    return await this.withTransaction(async (tx) => {
      await this.executeOn(
        tx,
        `SELECT id FROM purchase_requests WHERE id = ? FOR UPDATE`,
        [input.purchaseRequestId],
      );
      const existing = await this.executeOn(
        tx,
        `SELECT id FROM purchase_orders WHERE purchase_request_id = ? FOR UPDATE`,
        [input.purchaseRequestId],
      );
      if (existing.length > 0) throw new PurchaseOrderAlreadyExistsError();

      const data = await this.loadRequestData(
        (sql, params) => this.executeOn(tx, sql, params),
        input.purchaseRequestId,
      );
      assertOrderable(data, input.purchaseRequestId);
      const order = computePurchaseOrder(data.source, input);
      const { provider } = data;

      const inserted = await this.executeOn(
        tx,
        `INSERT INTO purchase_orders
           (purchase_request_id, order_date, procedure_number, provider_id,
            provider_name, provider_rfc, provider_address, provider_phone,
            provider_email, delivery_address, delivery_date, subtotal, iva,
            retention_iva, retention_isr, total, created_by)
         VALUES (?, CURDATE(), ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         RETURNING id`,
        [
          input.purchaseRequestId,
          data.folio,
          provider.id,
          provider.name,
          provider.rfc,
          provider.address,
          provider.phone,
          provider.email,
          order.deliveryAddress,
          order.deliveryDate,
          order.totals.subtotal,
          order.totals.iva,
          order.totals.retentionIva,
          order.totals.retentionIsr,
          order.totals.total,
          viewerId,
        ],
      );
      const orderId = String(inserted[0].id);
      await this.insertLines(tx, orderId, order.lines);
      return orderId;
    });
  }

  private async insertLines(
    tx: Tx,
    orderId: string,
    lines: ReturnType<typeof computePurchaseOrder>['lines'],
  ): Promise<void> {
    for (const line of lines) {
      await this.executeOn(
        tx,
        `INSERT INTO purchase_order_items
           (purchase_order_id, product_item_id, position, budget_item_code,
            description, measurement_unit_name, quantity, unit_price, amount)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          orderId,
          line.productItemId,
          line.position,
          line.budgetItemCode,
          line.description,
          line.measurementUnitName,
          line.quantity,
          line.unitPrice,
          line.amount,
        ],
      );
    }
  }

  private async withLines(
    order: PurchaseOrderView | null,
  ): Promise<PurchaseOrderView | null> {
    if (!order) return null;
    const rows = await this.execute(
      `SELECT product_item_id, position, budget_item_code, description,
              measurement_unit_name, quantity, unit_price, amount
       FROM purchase_order_items
       WHERE purchase_order_id = ?
       ORDER BY position`,
      [order.id],
    );
    return {
      ...order,
      lines: rows.map((row) => ({
        productItemId: String(row.product_item_id),
        position: Number(row.position),
        budgetItemCode: String(row.budget_item_code),
        description: String(row.description),
        measurementUnitName: String(row.measurement_unit_name),
        quantity: Number(row.quantity),
        unitPrice: Number(row.unit_price),
        amount: Number(row.amount),
      })),
    };
  }

  // Lee la solicitud, su proveedor adjudicado y los precios de su Cuadro o
  // Anexo. Sirve igual dentro de una transacción que fuera de ella.
  private async loadRequestData(
    run: RunQuery,
    purchaseRequestId: string,
  ): Promise<PurchaseOrderRequestData | null> {
    const [request] = await run(
      `SELECT pr.id, pr.folio, pr.status, pr.purchase_type,
              pr.final_subtotal, pr.final_iva, pr.final_retention_iva,
              pr.final_retention_isr, pr.total_amount_final,
              p.id AS provider_id, p.name AS provider_name,
              p.rfc AS provider_rfc, p.tax_address, p.phone, p.email,
              cc.id AS chart_id,
              DATE_FORMAT(cc.delivery_date, '%Y-%m-%d') AS chart_delivery_date
       FROM purchase_requests pr
       LEFT JOIN providers p ON p.id = pr.awarded_provider_id
       LEFT JOIN comparative_charts cc ON cc.purchase_request_id = pr.id
       WHERE pr.id = ?`,
      [purchaseRequestId],
    );
    if (!request) return null;

    const lineRows = await run(
      `SELECT pi.id, pi.position, pi.quantity, pi.description,
              bi.code AS budget_item_code, mu.name AS measurement_unit_name,
              (SELECT cci.unit_cost
               FROM comparative_chart_items cci
               JOIN comparative_chart_providers ccp
                 ON ccp.id = cci.comparative_chart_provider_id
               JOIN comparative_charts cc ON cc.id = ccp.comparative_chart_id
               WHERE cci.product_item_id = pi.id
                 AND ccp.provider_id = cc.awarded_provider_id) AS chart_unit_price,
              (SELECT tai.unit_price
               FROM technical_annex_items tai
               WHERE tai.product_item_id = pi.id
               LIMIT 1) AS annex_unit_price
       FROM product_items pi
       JOIN budget_items bi ON bi.id = pi.budget_item_id
       JOIN measurement_units mu ON mu.id = pi.measurement_unit_id
       WHERE pi.purchase_request_id = ?
       ORDER BY pi.position`,
      [purchaseRequestId],
    );

    const purchaseType = (request.purchase_type ?? null) as PurchaseType | null;
    const priceSource = resolvePriceSource(
      Boolean(request.chart_id),
      purchaseType,
    );
    const provider: PurchaseOrderProvider | null = request.provider_id
      ? {
          id: Number(request.provider_id),
          name: String(request.provider_name),
          rfc: String(request.provider_rfc),
          address: formatTaxAddress(request.tax_address),
          phone: request.phone ?? null,
          email: request.email ?? null,
        }
      : null;

    return {
      purchaseRequestId,
      folio: String(request.folio),
      status: String(request.status),
      purchaseType,
      provider,
      source: {
        priceSource,
        deliveryDate: request.chart_delivery_date ?? null,
        lines: lineRows.map((row) => ({
          productItemId: String(row.id),
          position: Number(row.position),
          budgetItemCode: String(row.budget_item_code),
          description: String(row.description),
          measurementUnitName: String(row.measurement_unit_name),
          quantity: Number(row.quantity),
          suggestedUnitPrice: suggestedPrice(row, priceSource),
        })),
        totals: {
          subtotal: Number(request.final_subtotal),
          iva: Number(request.final_iva),
          retentionIva: Number(request.final_retention_iva),
          retentionIsr: Number(request.final_retention_isr),
          total: Number(request.total_amount_final),
        },
      },
    };
  }
}
