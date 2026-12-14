import type { PurchaseRequestComponentView } from './purchase-request.ports';

export const VARIOS = 'VARIOS';

export interface RequestHeaderRef {
  code: string;
  name: string;
}

export interface RequestHeader {
  component: RequestHeaderRef;
  activity: RequestHeaderRef;
  fundingSource: RequestHeaderRef;
  administrativeUnit: RequestHeaderRef;
}

const VARIOS_REF: RequestHeaderRef = { code: VARIOS, name: VARIOS };

// Regla VARIOS (CC-08): si la solicitud tiene más de una fila de distribución,
// componente, actividad, fuente de financiamiento, unidad administrativa y sus
// claves muestran VARIOS.
export function buildRequestHeader(
  components: PurchaseRequestComponentView[],
): RequestHeader {
  if (components.length !== 1) {
    return {
      component: VARIOS_REF,
      activity: VARIOS_REF,
      fundingSource: VARIOS_REF,
      administrativeUnit: VARIOS_REF,
    };
  }
  const [row] = components;
  return {
    component: { code: row.component.code, name: row.component.name },
    activity: { code: row.activity.code, name: row.activity.name },
    fundingSource: {
      code: row.fundingSource.code,
      name: row.fundingSource.name,
    },
    administrativeUnit: {
      code: row.administrativeUnit.code,
      name: row.administrativeUnit.name,
    },
  };
}
