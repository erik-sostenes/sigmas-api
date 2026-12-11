import type { RequestStatus } from './purchase-request.model';
import type {
  Inbox,
  StatusGroup,
  StatusGroupCondition,
} from './purchase-request.ports';

// Etapas (pestañas) de cada bandeja (docs/BUSINESS_RULES.md, sección 6).
// "por_validar" es lo que le toca a quien consulta: para el solicitante, que nadie la
// haya tocado; para las demás áreas, que esté esperando su decisión.
// Las mismas condiciones sirven para filtrar, contar y calcular statusGroup.
// Al agregar un estado al flujo hay que asignarlo aquí en cada bandeja que lo vea.

export const SUFFICIENCY_PENDING_STATUSES: readonly RequestStatus[] = [
  'APRUEBA_LIDER',
  'PENDIENTE_APROBACION_SUFICIENCIA',
];
export const REVIEW_PENDING_STATUSES: readonly RequestStatus[] = [
  'APRUEBA_SUFICIENCIA',
];
export const REVIEW_VISIBLE_STATUSES: readonly RequestStatus[] = [
  'APRUEBA_SUFICIENCIA',
  'FINALIZADA',
];
const APPROVED: readonly RequestStatus[] = ['FINALIZADA'];

const APPROVED_AFTER_SUFFICIENCY: readonly RequestStatus[] = [
  'APRUEBA_SUFICIENCIA',
  'FINALIZADA',
];

const REJECTED: readonly RequestStatus[] = [
  'RECHAZA_LIDER',
  'RECHAZA_SUFICIENCIA',
  'RECHAZA_RECURSOS',
  'RECHAZA_SUFICIENCIA_FINAL',
];

// No terminales después de que todos los líderes aprobaron.
const AFTER_LEADERS: readonly RequestStatus[] = [
  'APRUEBA_LIDER',
  'AUTORIZA_SUFICIENCIA',
  'EN_REVISION_RECURSOS',
  'PENDIENTE_APROBACION_SUFICIENCIA',
  'APRUEBA_SUFICIENCIA',
];

const terminal = {
  aprobadas: { statuses: APPROVED },
  rechazadas: { statuses: REJECTED },
};

export const INBOX_STAGES: Record<
  Inbox,
  Record<StatusGroup, StatusGroupCondition>
> = {
  // Solicitante: por validar = ningún líder ha decidido.
  mine: {
    por_validar: { statuses: [], solicitado: 'sin_decisiones' },
    en_proceso: { statuses: AFTER_LEADERS, solicitado: 'con_decisiones' },
    ...terminal,
  },
  // Líder: por decidir = le queda una fila suya pendiente.
  leader: {
    por_validar: { statuses: [], solicitado: 'fila_propia_pendiente' },
    en_proceso: {
      statuses: AFTER_LEADERS,
      solicitado: 'sin_fila_propia_pendiente',
    },
    ...terminal,
  },
  // Suficiencia: por decidir = primera o segunda revisión.
  sufficiency: {
    por_validar: {
      statuses: SUFFICIENCY_PENDING_STATUSES,
    },
    en_proceso: {
      statuses: ['AUTORIZA_SUFICIENCIA', 'EN_REVISION_RECURSOS'],
    },
    aprobadas: { statuses: APPROVED_AFTER_SUFFICIENCY },
    rechazadas: { statuses: REJECTED },
  },
  // Recursos materiales: por decidir = le llegó o está haciendo el estudio de mercado.
  resources: {
    por_validar: { statuses: ['AUTORIZA_SUFICIENCIA', 'EN_REVISION_RECURSOS'] },
    en_proceso: {
      statuses: ['PENDIENTE_APROBACION_SUFICIENCIA'],
    },
    aprobadas: { statuses: APPROVED_AFTER_SUFFICIENCY },
    rechazadas: { statuses: REJECTED },
  },
  // Servicios administrativos: por finalizar = APRUEBA_SUFICIENCIA; finalizadas = FINALIZADA.
  review: {
    por_validar: { statuses: REVIEW_PENDING_STATUSES },
    en_proceso: { statuses: [] },
    aprobadas: { statuses: APPROVED },
    rechazadas: { statuses: [] },
  },
};
