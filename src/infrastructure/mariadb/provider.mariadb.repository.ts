import { Inject, Injectable } from '@nestjs/common';
import type { Pool } from 'mariadb';
import { MARIADB_POOL } from './mariadb.connection';
import { isDuplicateEntry } from './mariadb.errors';
import {
  type CreateProviderInput,
  normalizeTaxAddress,
  type Provider,
  type ProviderTaxAddress,
  TAX_ADDRESS_KEYS,
  type TaxAddressKey,
  type UpdateProviderInput,
} from '../../business/provider.model';
import type {
  ProviderEvaluationPeriod,
  ProviderEvaluationSourceRow,
} from '../../business/provider-evaluation-report';
import { ProviderRfcAlreadyExistsError } from '../../business/provider.errors';
import {
  type ListProvidersFilter,
  ProviderRepositoryI,
} from '../../business/provider.ports';

// Columna de la tabla providers para cada llave del domicilio fiscal.
export const TAX_ADDRESS_COLUMNS = {
  tipo_vialidad: 'tax_street_type',
  calle: 'tax_street',
  numero_exterior: 'tax_exterior_number',
  numero_interior: 'tax_interior_number',
  tipo_asentamiento: 'tax_settlement_type',
  colonia: 'tax_settlement',
  clave_localidad: 'tax_locality_code',
  localidad: 'tax_locality',
  clave_municipio: 'tax_municipality_code',
  municipio: 'tax_municipality',
  clave_entidad_federativa: 'tax_state_code',
  entidad_federativa: 'tax_state',
  codigo_postal: 'tax_postal_code',
} as const satisfies Record<TaxAddressKey, string>;

type TaxAddressColumn = (typeof TAX_ADDRESS_COLUMNS)[TaxAddressKey];

type ProviderRow = {
  id: number;
  rfc: string;
  name: string;
  is_active: number | boolean;
  phone: string | null;
  email: string | null;
  bank: string | null;
  clabe: string | null;
} & Record<TaxAddressColumn, string | null>;

type ProviderEvaluationReportDbRow = {
  provider_id: number | bigint;
  provider_name: string;
  precio: number | bigint | string;
  tiempo_entrega: number | bigint | string;
  tiempo_respuesta: number | bigint | string;
  financiamiento: number | bigint | string;
  garantia: number | bigint | string;
  total: number | bigint | string;
};

export const TAX_ADDRESS_COLUMN_LIST = TAX_ADDRESS_KEYS.map(
  (key) => TAX_ADDRESS_COLUMNS[key],
);

const PROVIDER_COLUMNS = [
  'id, rfc, name, is_active, phone, email, bank, clabe',
  ...TAX_ADDRESS_COLUMN_LIST,
].join(', ');

// Arma el domicilio fiscal desde las columnas de una fila de providers.
export function taxAddressFromRow(
  row: Partial<Record<TaxAddressColumn, string | null>>,
): ProviderTaxAddress | null {
  const taxAddress: ProviderTaxAddress = {};
  for (const key of TAX_ADDRESS_KEYS) {
    taxAddress[key] = row[TAX_ADDRESS_COLUMNS[key]];
  }
  return normalizeTaxAddress(taxAddress) ?? null;
}

// Valores en el mismo orden que TAX_ADDRESS_COLUMN_LIST.
function toTaxAddressValues(
  taxAddress: ProviderTaxAddress | null | undefined,
): (string | null)[] {
  return TAX_ADDRESS_KEYS.map((key) => taxAddress?.[key] ?? null);
}

@Injectable()
export class ProviderMariaDBRepository implements ProviderRepositoryI {
  constructor(@Inject(MARIADB_POOL) private readonly pool: Pool) {}

  async findAll(filter?: ListProvidersFilter): Promise<Provider[]> {
    const conditions: string[] = [];
    const params: unknown[] = [];

    if (filter?.activeOnly !== false) {
      conditions.push('is_active = TRUE');
    }

    const search = filter?.search?.trim();
    if (search) {
      conditions.push('(name LIKE ? OR rfc LIKE ?)');
      params.push(`%${search}%`, `%${search}%`);
    }

    const whereSql =
      conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const rows = await this.pool.execute<ProviderRow[]>(
      `SELECT ${PROVIDER_COLUMNS}
       FROM providers
       ${whereSql}
       ORDER BY name ASC`,
      params,
    );

    return rows.map((row) => this.mapRow(row));
  }

  async findById(id: number): Promise<Provider | null> {
    const rows = await this.pool.execute<ProviderRow[]>(
      `SELECT ${PROVIDER_COLUMNS}
       FROM providers
       WHERE id = ?
       LIMIT 1`,
      [id],
    );
    return rows[0] ? this.mapRow(rows[0]) : null;
  }

  async findActiveByIds(ids: number[]): Promise<Provider[]> {
    if (ids.length === 0) return [];
    const placeholders = ids.map(() => '?').join(', ');
    const rows = await this.pool.execute<ProviderRow[]>(
      `SELECT ${PROVIDER_COLUMNS}
       FROM providers
       WHERE is_active = TRUE AND id IN (${placeholders})`,
      ids,
    );
    return rows.map((row) => this.mapRow(row));
  }

  async findActiveById(id: number): Promise<Provider | null> {
    const rows = await this.pool.execute<ProviderRow[]>(
      `SELECT ${PROVIDER_COLUMNS}
       FROM providers
       WHERE is_active = TRUE AND id = ?
       LIMIT 1`,
      [id],
    );
    return rows[0] ? this.mapRow(rows[0]) : null;
  }

  async create(input: CreateProviderInput): Promise<Provider> {
    const taxAddressPlaceholders = TAX_ADDRESS_COLUMN_LIST.map(() => '?');
    try {
      const result = await this.pool.execute<{ insertId?: number | bigint }>(
        `INSERT INTO providers
           (rfc, name, is_active, phone, email, bank, clabe,
            ${TAX_ADDRESS_COLUMN_LIST.join(', ')})
         VALUES (?, ?, TRUE, ?, ?, ?, ?, ${taxAddressPlaceholders.join(', ')})`,
        [
          input.rfc,
          input.name,
          input.phone ?? null,
          input.email ?? null,
          input.bank ?? null,
          input.clabe ?? null,
          ...toTaxAddressValues(input.taxAddress),
        ],
      );
      const id = Number(result.insertId);
      const created = await this.findById(id);
      if (!created) {
        throw new Error('No se pudo recuperar el proveedor recién creado.');
      }
      return created;
    } catch (error) {
      if (isDuplicateEntry(error)) {
        throw new ProviderRfcAlreadyExistsError(input.rfc);
      }
      throw error;
    }
  }

  async update(
    id: number,
    input: UpdateProviderInput,
  ): Promise<Provider | null> {
    const sets: string[] = [];
    const params: unknown[] = [];

    if (input.rfc !== undefined) {
      sets.push('rfc = ?');
      params.push(input.rfc);
    }
    if (input.name !== undefined) {
      sets.push('name = ?');
      params.push(input.name);
    }
    if (input.isActive !== undefined) {
      sets.push('is_active = ?');
      params.push(input.isActive);
    }
    if (input.phone !== undefined) {
      sets.push('phone = ?');
      params.push(input.phone);
    }
    if (input.email !== undefined) {
      sets.push('email = ?');
      params.push(input.email);
    }
    if (input.bank !== undefined) {
      sets.push('bank = ?');
      params.push(input.bank);
    }
    if (input.clabe !== undefined) {
      sets.push('clabe = ?');
      params.push(input.clabe);
    }
    if (input.taxAddress !== undefined) {
      sets.push(...TAX_ADDRESS_COLUMN_LIST.map((column) => `${column} = ?`));
      params.push(...toTaxAddressValues(input.taxAddress));
    }

    if (sets.length === 0) {
      return await this.findById(id);
    }

    params.push(id);
    try {
      await this.pool.execute(
        `UPDATE providers SET ${sets.join(', ')} WHERE id = ?`,
        params,
      );
    } catch (error) {
      if (isDuplicateEntry(error) && input.rfc) {
        throw new ProviderRfcAlreadyExistsError(input.rfc);
      }
      throw error;
    }

    return await this.findById(id);
  }

  async findEvaluationReportRows(
    period: ProviderEvaluationPeriod,
  ): Promise<ProviderEvaluationSourceRow[]> {
    const rows = await this.pool.execute<ProviderEvaluationReportDbRow[]>(
      `WITH finalized_requests AS (
         SELECT pr.id AS purchase_request_id,
                MAX(prh.created_at) AS finalized_at
         FROM purchase_requests pr
         INNER JOIN purchase_request_history prh
           ON prh.purchase_request_id = pr.id
          AND prh.status_after = 'FINALIZADA'
         WHERE pr.status = 'FINALIZADA'
         GROUP BY pr.id
       ),
       ranked_evaluations AS (
         SELECT cc.awarded_provider_id AS provider_id,
                p.name AS provider_name,
                ccp.id AS comparative_chart_provider_id,
                ccp.total_score AS total,
                ROW_NUMBER() OVER (
                  PARTITION BY cc.awarded_provider_id
                  ORDER BY fr.finalized_at DESC, fr.purchase_request_id DESC
                ) AS rn
         FROM finalized_requests fr
         INNER JOIN comparative_charts cc
           ON cc.purchase_request_id = fr.purchase_request_id
         INNER JOIN comparative_chart_providers ccp
           ON ccp.comparative_chart_id = cc.id
          AND ccp.provider_id = cc.awarded_provider_id
         INNER JOIN providers p
           ON p.id = cc.awarded_provider_id
         WHERE fr.finalized_at >= TIMESTAMP(?)
           AND fr.finalized_at < TIMESTAMP(DATE_ADD(?, INTERVAL 1 DAY))
       )
       SELECT re.provider_id,
              re.provider_name,
              COALESCE(MAX(CASE WHEN cce.criterion = 'PRECIO' THEN cce.score END), 0) AS precio,
              COALESCE(MAX(CASE WHEN cce.criterion = 'TIEMPO_ENTREGA' THEN cce.score END), 0) AS tiempo_entrega,
              COALESCE(MAX(CASE WHEN cce.criterion = 'TIEMPO_RESPUESTA' THEN cce.score END), 0) AS tiempo_respuesta,
              COALESCE(MAX(CASE WHEN cce.criterion = 'FINANCIAMIENTO' THEN cce.score END), 0) AS financiamiento,
              COALESCE(MAX(CASE WHEN cce.criterion = 'GARANTIA' THEN cce.score END), 0) AS garantia,
              re.total
       FROM ranked_evaluations re
       LEFT JOIN comparative_chart_evaluations cce
         ON cce.comparative_chart_provider_id = re.comparative_chart_provider_id
       WHERE re.rn = 1
       GROUP BY re.provider_id, re.provider_name, re.total
       ORDER BY re.provider_name ASC`,
      [period.startDate, period.endDate],
    );

    return rows.map((row) => ({
      providerId: Number(row.provider_id),
      providerName: row.provider_name,
      precio: Number(row.precio),
      tiempoEntrega: Number(row.tiempo_entrega),
      tiempoRespuesta: Number(row.tiempo_respuesta),
      financiamiento: Number(row.financiamiento),
      garantia: Number(row.garantia),
      total: Number(row.total),
    }));
  }

  private mapRow(row: ProviderRow): Provider {
    return {
      id: Number(row.id),
      rfc: row.rfc,
      name: row.name,
      isActive: Boolean(row.is_active),
      phone: row.phone ?? null,
      email: row.email ?? null,
      bank: row.bank ?? null,
      clabe: row.clabe ?? null,
      taxAddress: taxAddressFromRow(row),
    };
  }
}
