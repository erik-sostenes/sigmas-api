import type { PurchaseOrderTotals } from './purchase-order.model';
import { usesFinalRegistration } from './purchase-request.model';
import type {
  PurchaseRequestUserView,
  PurchaseRequestView,
} from './purchase-request.ports';
import { buildRequestHeader, type RequestHeaderRef } from './request-header';

// Datos de la página 1 de la solicitud, ya listos para mostrarse. Los usan el
// Excel y la vista previa, así ambos muestran exactamente lo mismo.
export interface RequestForm {
  folio: string;
  createdAt: Date;
  // Campos 3 a 11, en mayúsculas como el formato impreso.
  requestingArea: string;
  fundingSource: RequestHeaderRef;
  component: RequestHeaderRef;
  activity: RequestHeaderRef;
  administrativeUnit: RequestHeaderRef;
  // Campos 12 a 16, con el importe final sin IVA.
  items: RequestFormItem[];
  // Campos 16 a 20.
  totals: PurchaseOrderTotals;
  // Normas ISO de la solicitud, en su recuadro arriba de la justificación (decisión 22-dic).
  isos: string[];
  // Campo 21.
  justification: string;
  // Campos 22 a 27, en dos filas de tres recuadros.
  signatures: RequestFormSignature[][];
}

export interface RequestFormItem {
  budgetItem: string;
  quantity: number;
  measurementUnit: string;
  description: string;
  // null cuando el importe por partida no se conoce y va en blanco (IL-06).
  amount: number | null;
}

export interface RequestFormSignature {
  title: string;
  position: string;
  // Vacío cuando el sistema no conoce a quien firma; se escribe a mano.
  name: string;
}

// Firmantes que el sistema conoce; los demás nombres se escriben a mano.
type KnownSigner = 'requester' | 'leader';

const SIGNATURE_ROWS: {
  title: string;
  position: string;
  signer?: KnownSigner;
}[][] = [
  [
    { title: 'SOLICITA', position: '', signer: 'requester' },
    { title: 'LÍDER DE LA ACTIVIDAD', position: '', signer: 'leader' },
    {
      title: 'SUFICIENCIA PRESUPUESTAL',
      position: 'DIRECTOR(A) DE PLANEACIÓN Y VINCULACIÓN',
    },
  ],
  [
    {
      title: 'REVISA',
      position: 'SUBDIRECTOR(A) DE SERVICIOS ADMINISTRATIVOS',
    },
    { title: 'AUTORIZA', position: 'DIRECTOR GENERAL' },
    { title: 'REVISA REQUISITOS FISCALES', position: 'RECURSOS FINANCIEROS' },
  ],
];

export function buildRequestForm(request: PurchaseRequestView): RequestForm {
  const header = buildRequestHeader(request.components);
  // Con varias filas, el líder de la primera (sección 16, punto 4).
  const [firstRow] = request.components;
  const showsItemAmounts = !usesFinalRegistration(request.purchaseType);
  const names: Record<KnownSigner, string> = {
    requester: personName(request.requester),
    leader: firstRow ? personName(firstRow.leader) : '',
  };

  return {
    folio: request.folio,
    createdAt: request.createdAt,
    requestingArea: toUpper(request.requester.department.name),
    fundingSource: upperRef(header.fundingSource),
    component: upperRef(header.component),
    activity: upperRef(header.activity),
    administrativeUnit: upperRef(header.administrativeUnit),
    items: request.productItems.map((item) => ({
      budgetItem: item.budgetItem.code,
      quantity: item.quantity,
      measurementUnit: item.measurementUnit.name,
      description: item.description,
      amount: showsItemAmounts ? item.finalAmount : null,
    })),
    totals: {
      subtotal: request.finalSubtotal,
      iva: request.finalIva,
      retentionIva: request.finalRetentionIva,
      retentionIsr: request.finalRetentionIsr,
      total: request.totalAmountFinal,
    },
    isos: request.isos.map((iso) => iso.name),
    justification: request.justification,
    signatures: SIGNATURE_ROWS.map((row) =>
      row.map(({ title, position, signer }) => ({
        title,
        position,
        name: signer ? names[signer] : '',
      })),
    ),
  };
}

function toUpper(text: string): string {
  return text.toLocaleUpperCase('es-MX');
}

function upperRef(ref: RequestHeaderRef): RequestHeaderRef {
  return { code: ref.code, name: toUpper(ref.name) };
}

function personName(user: PurchaseRequestUserView): string {
  return [user.title, user.firstName, user.lastName].filter(Boolean).join(' ');
}
