import { FUNDING_SOURCE_CODE } from './funding-source.model';
import { countPendingRaasEntryFields, type RaasEntry } from './raas-entry';
import { MONEY_UNITS_PER_PESO, roundMoney } from './money';
import type { ProviderTaxAddress } from './provider.model';
import type { PurchaseType } from './purchase-request.model';
import { SPANISH_MONTHS, type ReportPeriod } from './report-period';
import { VARIOS } from './request-header';

// Reporte RAAS (Recursos Materiales): una fila por solicitud creada en el
// periodo, con las columnas que el sistema conoce. Reglas: BUSINESS_RULES.md.

// Modalidad (columna AG). La letra I, N o E de la licitación se agrega por fuera.
const RAAS_MODALITY: Record<PurchaseType, string> = {
  COMPRA_MOSTRADOR: 'Ad',
  COMPRA_ADJ_DIRECTA: 'Ad',
  COMPRA_INVITACION: 'ICTP',
  COMPRA_LICITACION: 'LP',
};

// Presupuesto (columna W), con los nombres y el orden que usa el RAAS.
const RAAS_FUNDING_LABELS: readonly { code: string; label: string }[] = [
  { code: FUNDING_SOURCE_CODE.FEDERAL_FISCAL, label: 'Federal/Fiscal' },
  { code: FUNDING_SOURCE_CODE.FEDERAL, label: 'Federal' },
  { code: FUNDING_SOURCE_CODE.FISCAL, label: 'Fiscal' },
  { code: FUNDING_SOURCE_CODE.OWN_INCOME, label: 'Ingresos Propios' },
];

const DESCRIPTION_SEPARATOR = '; ';
const BUDGET_ITEM_SEPARATOR = ', ';
const FUNDING_SEPARATOR = '/';

export interface RaasProviderQuote {
  name: string;
  rfc: string;
  total: number;
}

export interface RaasContractedProvider {
  name: string;
  rfc: string;
  email: string | null;
  taxAddress: ProviderTaxAddress | null;
}

export interface RaasDistributionRow {
  administrativeUnitCode: string;
  componentCode: string;
  activityCode: string;
  fundingSourceCode: string;
  finalAmount: number;
}

export interface RaasReportSourceRow {
  purchaseRequestId: string;
  folio: string;
  requestDate: string;
  purchaseType: PurchaseType | null;
  requesterName: string;
  department: string | null;
  productDescriptions: string[];
  budgetItemCodes: string[];
  distribution: RaasDistributionRow[];
  // Proveedores del Cuadro Comparativo, en orden de posición (1 a 3).
  quotes: RaasProviderQuote[];
  awardedProvider: RaasContractedProvider | null;
  deliveryDate: string | null;
  finalSubtotal: number;
  totalAmountFinal: number;
  finalRetentionIsr: number;
  // Lo que Recursos Materiales capturó a mano (campos en null si no hay nada).
  entry: RaasEntry;
}

export interface RaasFundingAmounts {
  federal: number | null;
  fiscal: number | null;
  ownIncome: number | null;
}

export interface RaasReportRow extends RaasFundingAmounts {
  purchaseRequestId: string;
  folio: string;
  year: number;
  month: string;
  requestDate: string;
  requesterName: string;
  department: string | null;
  administrativeUnit: string;
  component: string;
  activity: string;
  budgetItems: string;
  fundingSources: string;
  // Descripciones de los productos: columnas A (ESTATUS) y AI (CONCEPTO).
  concept: string;
  marketStudy: RaasProviderQuote[];
  modality: string | null;
  // Proveedor y montos: solo cuando ya hay monto final.
  contractedProvider: RaasContractedProvider | null;
  deliveryDate: string | null;
  // Subtotal final del pago (sin IVA ni retenciones).
  paymentSubtotal: number | null;
  contractAmount: number | null;
  retentionIsr: number | null;
  entry: RaasEntry;
  // Campos capturados a mano que siguen vacíos.
  pendingEntryFields: number;
}

export interface RaasReport extends ReportPeriod {
  rows: RaasReportRow[];
}

function uniqueValues(values: string[]): string[] {
  return [...new Set(values)];
}

function singleOrMultiple(values: string[]): string {
  const unique = uniqueValues(values);
  // Más de un componente, actividad o unidad administrativa: regla VARIOS (CC-08).
  return unique.length > 1 ? VARIOS : (unique[0] ?? '');
}

function fundingSourcesLabel(distribution: RaasDistributionRow[]): string {
  const codes = new Set(distribution.map((row) => row.fundingSourceCode));
  return RAAS_FUNDING_LABELS.filter(({ code }) => codes.has(code))
    .map(({ label }) => label)
    .join(FUNDING_SEPARATOR);
}

function amountOrNull(amount: number): number | null {
  return amount > 0 ? roundMoney(amount) : null;
}

/**
 * Suma el monto final por fuente. Federal/Fiscal se divide a la mitad y la
 * unidad mínima impar (0.0001) va a Fiscal.
 */
function splitFundingAmounts(
  distribution: RaasDistributionRow[],
): RaasFundingAmounts {
  let federal = 0;
  let fiscal = 0;
  let ownIncome = 0;

  for (const row of distribution) {
    switch (row.fundingSourceCode) {
      case FUNDING_SOURCE_CODE.FEDERAL:
        federal += row.finalAmount;
        break;
      case FUNDING_SOURCE_CODE.FISCAL:
        fiscal += row.finalAmount;
        break;
      case FUNDING_SOURCE_CODE.OWN_INCOME:
        ownIncome += row.finalAmount;
        break;
      case FUNDING_SOURCE_CODE.FEDERAL_FISCAL: {
        const units = Math.round(row.finalAmount * MONEY_UNITS_PER_PESO);
        const federalHalf = Math.floor(units / 2) / MONEY_UNITS_PER_PESO;
        federal += federalHalf;
        fiscal += row.finalAmount - federalHalf;
        break;
      }
    }
  }

  return {
    federal: amountOrNull(federal),
    fiscal: amountOrNull(fiscal),
    ownIncome: amountOrNull(ownIncome),
  };
}

const NO_FUNDING_AMOUNTS: RaasFundingAmounts = {
  federal: null,
  fiscal: null,
  ownIncome: null,
};

// En Mostrador no hay Cuadro Comparativo: la investigación de mercado es el
// proveedor adjudicado con el monto final.
function marketStudy(
  source: RaasReportSourceRow,
  contractedProvider: RaasContractedProvider | null,
): RaasProviderQuote[] {
  if (source.quotes.length > 0) {
    return source.quotes;
  }
  if (source.purchaseType === 'COMPRA_MOSTRADOR' && contractedProvider) {
    return [
      {
        name: contractedProvider.name,
        rfc: contractedProvider.rfc,
        total: source.totalAmountFinal,
      },
    ];
  }
  return [];
}

function toRaasRow(source: RaasReportSourceRow): RaasReportRow {
  const [year, month] = source.requestDate.split('-').map(Number);
  const hasFinalAmount = source.totalAmountFinal > 0;
  const contractedProvider = hasFinalAmount ? source.awardedProvider : null;
  const amounts = hasFinalAmount
    ? splitFundingAmounts(source.distribution)
    : NO_FUNDING_AMOUNTS;

  return {
    purchaseRequestId: source.purchaseRequestId,
    folio: source.folio,
    year,
    month: SPANISH_MONTHS[month - 1],
    requestDate: source.requestDate,
    requesterName: source.requesterName,
    department: source.department,
    administrativeUnit: singleOrMultiple(
      source.distribution.map((row) => row.administrativeUnitCode),
    ),
    component: singleOrMultiple(
      source.distribution.map((row) => row.componentCode),
    ),
    activity: singleOrMultiple(
      source.distribution.map((row) => row.activityCode),
    ),
    budgetItems: uniqueValues(source.budgetItemCodes).join(
      BUDGET_ITEM_SEPARATOR,
    ),
    fundingSources: fundingSourcesLabel(source.distribution),
    concept: source.productDescriptions.join(DESCRIPTION_SEPARATOR),
    marketStudy: marketStudy(source, contractedProvider),
    modality: source.purchaseType ? RAAS_MODALITY[source.purchaseType] : null,
    contractedProvider,
    deliveryDate: source.deliveryDate,
    paymentSubtotal: hasFinalAmount ? source.finalSubtotal : null,
    contractAmount: hasFinalAmount ? source.totalAmountFinal : null,
    retentionIsr: hasFinalAmount ? source.finalRetentionIsr : null,
    ...amounts,
    entry: source.entry,
    pendingEntryFields: countPendingRaasEntryFields(source.entry),
  };
}

/** Construye el reporte que comparten la bandeja, la vista previa y el archivo Excel. */
export function buildRaasReport(
  period: ReportPeriod,
  sourceRows: RaasReportSourceRow[],
): RaasReport {
  return { ...period, rows: sourceRows.map(toRaasRow) };
}
