import { Injectable } from '@nestjs/common';
import {
  PurchaseRequest,
  PurchaseRequestID,
  type RequestStatus,
  usesFinalRegistration,
} from './purchase-request.model';
import {
  type AssignPurchaseTypeInput,
  type AuthorizePurchaseOrderInput,
  type FinalizeReviewInput,
  type Inbox,
  type InboxFilters,
  type InboxSummary,
  type InboxVisibility,
  type LeaderDecisionInput,
  type LockedRequestContext,
  type PaginatedPurchaseRequests,
  type DocumentInbox,
  type PurchaseRequestView,
  type RegisterFinalAwardInput,
  type SegmentRequestInput,
  type SegmentRequestResult,
  type SendToSufficiencyInput,
  type SufficiencyDecisionInput,
  type FinalSufficiencyDecisionInput,
  type ResourcesRejectInput,
  PurchaseRequestLogicI,
  PurchaseRequestRepositoryI,
} from './purchase-request.ports';
import {
  PurchaseOrderRepositoryI,
  type PurchaseOrderView,
} from './purchase-order.ports';
import { parseRaasEntry, type RaasEntry } from './raas-entry';
import { buildRaasReport, type RaasReport } from './raas-report';
import { validateReportPeriod, type ReportPeriod } from './report-period';
import { buildRequestForm, type RequestForm } from './request-form';
import {
  buildRequestReverseForm,
  type RequestReverseForm,
} from './request-reverse-form';
import {
  PurchaseRequestNotFoundError,
  RequestDocumentNotAvailableError,
} from './purchase-request.errors';
import {
  APPROVED_AFTER_SUFFICIENCY,
  INBOX_STAGES,
  REVIEW_VISIBLE_STATUSES,
} from './purchase-request.stages';

// Mostrador, Invitación y Licitación: sus documentos salen del registro final (IL-04).
const FINAL_REGISTRATION_PENDING =
  'está disponible cuando Recursos Materiales registra el proveedor y el monto final.';

// Cada área ve las solicitudes desde que le llegan y las conserva como histórico.
// Las rechazadas antes de llegarle no las ve (docs/BUSINESS_RULES.md, sección 6).
const SUFFICIENCY_VISIBLE_STATUSES: readonly RequestStatus[] = [
  'APRUEBA_LIDER',
  'AUTORIZA_SUFICIENCIA',
  'RECHAZA_SUFICIENCIA',
  'EN_REVISION_RECURSOS',
  'RECHAZA_RECURSOS',
  'PENDIENTE_APROBACION_SUFICIENCIA',
  'APRUEBA_SUFICIENCIA',
  'AUTORIZA_ORDEN_COMPRA',
  'RECHAZA_SUFICIENCIA_FINAL',
  'FINALIZADA',
];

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

const INBOX_VISIBILITY: Record<Inbox, InboxVisibility> = {
  mine: { kind: 'requester' },
  leader: { kind: 'leader' },
  sufficiency: { kind: 'statuses', statuses: SUFFICIENCY_VISIBLE_STATUSES },
  resources: { kind: 'statuses', statuses: RESOURCES_VISIBLE_STATUSES },
  review: {
    kind: 'statuses',
    statuses: REVIEW_VISIBLE_STATUSES,
  },
};

// Solo Recursos Materiales y Servicios Administrativos ven el Cuadro Comparativo
// y el Anexo Técnico (CC-03, AT-02); en las demás bandejas llegan en null.
const STUDY_DOCUMENT_INBOXES: readonly Inbox[] = ['resources', 'review'];

function withStudyDocumentsFor(
  inbox: Inbox,
  view: PurchaseRequestView,
): PurchaseRequestView {
  if (STUDY_DOCUMENT_INBOXES.includes(inbox)) return view;
  return { ...view, comparativeChart: null, technicalAnnex: null };
}

@Injectable()
export class PurchaseRequestLogic implements PurchaseRequestLogicI {
  constructor(
    private readonly purchaseRequestRepository: PurchaseRequestRepositoryI,
    private readonly purchaseOrderRepository: PurchaseOrderRepositoryI,
  ) {}

  async create(request: PurchaseRequest): Promise<PurchaseRequestID> {
    const id = await this.purchaseRequestRepository.save(request);

    return id;
  }

  async resubmit(
    id: PurchaseRequestID,
    requesterId: string,
    request: PurchaseRequest,
  ): Promise<PurchaseRequestView> {
    const found = await this.purchaseRequestRepository.resubmitWithLock(
      id,
      requesterId,
      request,
    );
    if (!found) {
      throw new PurchaseRequestNotFoundError(id);
    }
    return await this.getInboxItem('mine', requesterId, id);
  }

  async listInbox(
    inbox: Inbox,
    viewerId: string,
    filters: InboxFilters,
  ): Promise<PaginatedPurchaseRequests> {
    const page = await this.purchaseRequestRepository.listInbox({
      ...filters,
      // leaderStatus solo aplica a la bandeja del líder
      leaderStatus: inbox === 'leader' ? filters.leaderStatus : undefined,
      // filtros de modalidad solo aplican a la bandeja de Recursos Materiales
      unclassified: inbox === 'resources' ? filters.unclassified : undefined,
      purchaseTypes: inbox === 'resources' ? filters.purchaseTypes : undefined,
      excludeRejected:
        inbox === 'resources' ? filters.excludeRejected : undefined,
      excludeFinalized:
        inbox === 'resources' ? filters.excludeFinalized : undefined,
      prioritizeUnclassified:
        inbox === 'resources' ? filters.prioritizeUnclassified : undefined,
      prioritizePending: inbox === 'leader' || inbox === 'sufficiency',
      statusGroup: filters.statusGroup
        ? INBOX_STAGES[inbox][filters.statusGroup]
        : undefined,
      stages: INBOX_STAGES[inbox],
      viewerId,
      visibility: INBOX_VISIBILITY[inbox],
    });
    return {
      ...page,
      data: page.data.map((view) => withStudyDocumentsFor(inbox, view)),
    };
  }

  async getInboxSummary(inbox: Inbox, viewerId: string): Promise<InboxSummary> {
    return await this.purchaseRequestRepository.summarizeInbox({
      viewerId,
      visibility: INBOX_VISIBILITY[inbox],
      groups: INBOX_STAGES[inbox],
    });
  }

  // 404 tanto si no existe como si no entra en la bandeja: no se revela que existe.
  async getInboxItem(
    inbox: Inbox,
    viewerId: string,
    id: PurchaseRequestID,
  ): Promise<PurchaseRequestView> {
    const item = await this.purchaseRequestRepository.findInboxItem({
      id,
      viewerId,
      visibility: INBOX_VISIBILITY[inbox],
      stages: INBOX_STAGES[inbox],
    });

    if (!item) {
      throw new PurchaseRequestNotFoundError(id);
    }

    return withStudyDocumentsFor(inbox, item);
  }

  // Regresa la solicitud tal como la ve el líder después de decidir.
  async decideAsLeader(
    input: LeaderDecisionInput,
  ): Promise<PurchaseRequestView> {
    const found = await this.purchaseRequestRepository.updateWithLock(
      input.purchaseRequestId,
      (request) => {
        const statusBefore = request.status;
        request.decideAsLeader(
          input.requestComponentId,
          input.leaderId,
          input.decision,
          input.justification,
        );
        return {
          requestComponentId: input.requestComponentId,
          statusBefore,
          statusAfter: request.status !== statusBefore ? request.status : null,
          decision: input.decision,
          userId: input.leaderId,
          justification: input.justification,
        };
      },
    );

    if (!found) {
      throw new PurchaseRequestNotFoundError(input.purchaseRequestId);
    }

    return await this.getInboxItem(
      'leader',
      input.leaderId,
      input.purchaseRequestId,
    );
  }

  // Primera revisión de suficiencia, con el monto estimado.
  async decideAsSufficiency(
    input: SufficiencyDecisionInput,
  ): Promise<PurchaseRequestView> {
    const found = await this.purchaseRequestRepository.updateWithLock(
      input.purchaseRequestId,
      (request) => {
        // Lo que suficiencia todavía no ve responde igual que si no existiera.
        if (!SUFFICIENCY_VISIBLE_STATUSES.includes(request.status)) {
          throw new PurchaseRequestNotFoundError(input.purchaseRequestId);
        }

        const statusBefore = request.status;
        if (input.decision === 'AUTORIZA') {
          request.authorizeBySufficiency();
        } else {
          request.rejectBySufficiency(input.justification);
        }
        return {
          statusBefore,
          statusAfter: request.status,
          decision: input.decision === 'AUTORIZA' ? 'APROBADO' : 'RECHAZADO',
          userId: input.userId,
          justification: input.justification,
        };
      },
    );

    if (!found) {
      throw new PurchaseRequestNotFoundError(input.purchaseRequestId);
    }

    return await this.getInboxItem(
      'sufficiency',
      input.userId,
      input.purchaseRequestId,
    );
  }

  // Segunda revisión de suficiencia, con los montos finales.
  async decideFinalAsSufficiency(
    input: FinalSufficiencyDecisionInput,
  ): Promise<PurchaseRequestView> {
    const found = await this.purchaseRequestRepository.updateWithLock(
      input.purchaseRequestId,
      (request) => {
        if (!SUFFICIENCY_VISIBLE_STATUSES.includes(request.status)) {
          throw new PurchaseRequestNotFoundError(input.purchaseRequestId);
        }

        const statusBefore = request.status;
        if (input.decision === 'APRUEBA') {
          request.approveBySufficiency();
        } else {
          request.rejectFinalBySufficiency(input.justification);
        }
        return {
          statusBefore,
          statusAfter: request.status,
          decision: input.decision === 'APRUEBA' ? 'APROBADO' : 'RECHAZADO',
          userId: input.userId,
          justification: input.justification,
        };
      },
    );

    if (!found) {
      throw new PurchaseRequestNotFoundError(input.purchaseRequestId);
    }

    return await this.getInboxItem(
      'sufficiency',
      input.userId,
      input.purchaseRequestId,
    );
  }

  async assignPurchaseType(
    input: AssignPurchaseTypeInput,
  ): Promise<PurchaseRequestView> {
    const found =
      await this.purchaseRequestRepository.assignPurchaseTypeWithLock(input);
    if (!found) {
      throw new PurchaseRequestNotFoundError(input.purchaseRequestId);
    }
    return await this.getInboxItem(
      'resources',
      input.userId,
      input.purchaseRequestId,
    );
  }

  async segmentRequest(
    input: SegmentRequestInput,
  ): Promise<SegmentRequestResult> {
    const result = await this.purchaseRequestRepository.segmentWithLock(input);
    if (!result) {
      throw new PurchaseRequestNotFoundError(input.purchaseRequestId);
    }
    const [original, derived] = await Promise.all([
      this.getInboxItem('resources', input.userId, input.purchaseRequestId),
      this.getInboxItem('resources', input.userId, result.derivedId),
    ]);
    return { original, derived };
  }

  async sendToSufficiency(
    input: SendToSufficiencyInput,
  ): Promise<PurchaseRequestView> {
    const found =
      await this.purchaseRequestRepository.sendToSufficiencyWithLock(input);
    if (!found) {
      throw new PurchaseRequestNotFoundError(input.purchaseRequestId);
    }
    return await this.getInboxItem(
      'resources',
      input.userId,
      input.purchaseRequestId,
    );
  }

  async registerFinalAward(
    input: RegisterFinalAwardInput,
  ): Promise<PurchaseRequestView> {
    const found =
      await this.purchaseRequestRepository.registerFinalAwardWithLock(input);
    if (!found) {
      throw new PurchaseRequestNotFoundError(input.purchaseRequestId);
    }
    return await this.getInboxItem(
      'resources',
      input.userId,
      input.purchaseRequestId,
    );
  }

  async rejectAsResources(
    input: ResourcesRejectInput,
  ): Promise<PurchaseRequestView> {
    const found = await this.purchaseRequestRepository.updateWithLock(
      input.purchaseRequestId,
      (request) => {
        if (!RESOURCES_VISIBLE_STATUSES.includes(request.status)) {
          throw new PurchaseRequestNotFoundError(input.purchaseRequestId);
        }

        const statusBefore = request.status;
        request.rejectByResources(input.justification);
        return {
          statusBefore,
          statusAfter: request.status,
          decision: 'RECHAZADO',
          userId: input.userId,
          justification: input.justification,
        };
      },
    );

    if (!found) {
      throw new PurchaseRequestNotFoundError(input.purchaseRequestId);
    }

    return await this.getInboxItem(
      'resources',
      input.userId,
      input.purchaseRequestId,
    );
  }

  async authorizePurchaseOrderAsReview(
    input: AuthorizePurchaseOrderInput,
  ): Promise<PurchaseRequestView> {
    return await this.decideAsReview(input, (request) =>
      request.authorizePurchaseOrderByReview(),
    );
  }

  // Solo se finaliza cuando Recursos Materiales ya generó la orden de compra;
  // se revisa dentro del bloqueo para que no se cuele una autorización en paralelo.
  async finalizeAsReview(
    input: FinalizeReviewInput,
  ): Promise<PurchaseRequestView> {
    return await this.decideAsReview(input, (request, locked) =>
      request.finalizeByReview(locked.hasPurchaseOrder),
    );
  }

  // Página 1 desde que Suficiencia aprueba los montos finales: el solicitante
  // la descarga para recabar firmas y Revisa la consulta (sección 14.1).
  async getRequestForm(
    inbox: DocumentInbox,
    viewerId: string,
    id: PurchaseRequestID,
  ): Promise<RequestForm> {
    const request = await this.getInboxItem(inbox, viewerId, id);
    if (!APPROVED_AFTER_SUFFICIENCY.includes(request.status)) {
      throw new RequestDocumentNotAvailableError(
        usesFinalRegistration(request.purchaseType)
          ? `La solicitud ${FINAL_REGISTRATION_PENDING}`
          : 'La solicitud está disponible cuando Suficiencia aprueba los montos finales.',
      );
    }
    return buildRequestForm(request);
  }

  // Reverso cuando ya existe la orden de compra; el importe neto es el total
  // de la orden (sección 14.1). Mostrador, Invitación y Licitación no tienen
  // orden: el reverso sale del registro final (IL-04, IL-05).
  async getReverseForm(
    inbox: DocumentInbox,
    viewerId: string,
    id: PurchaseRequestID,
  ): Promise<RequestReverseForm> {
    const request = await this.getInboxItem(inbox, viewerId, id);
    if (!usesFinalRegistration(request.purchaseType)) {
      const order = await this.findOrderOrFail(id, 'El reverso');
      return buildRequestReverseForm(request, order);
    }
    if (inbox === 'review') {
      if (
        !['APRUEBA_SUFICIENCIA', 'FINALIZADA'].includes(request.status)
      ) {
        throw new RequestDocumentNotAvailableError(
          `El reverso ${FINAL_REGISTRATION_PENDING}`,
        );
      }
      return buildRequestReverseForm(request, null);
    }
    if (request.status !== 'FINALIZADA') {
      throw new RequestDocumentNotAvailableError(
        'El reverso está disponible cuando Servicios Administrativos finaliza la solicitud.',
      );
    }
    return buildRequestReverseForm(request, null);
  }

  // Revisa consulta la orden en solo lectura; no la descarga (sección 14.1).
  async getPurchaseOrderAsReview(
    viewerId: string,
    id: PurchaseRequestID,
  ): Promise<PurchaseOrderView> {
    await this.getInboxItem('review', viewerId, id);
    return await this.findOrderOrFail(id, 'La orden de compra');
  }

  // Reporte RAAS de Recursos Materiales: solicitudes creadas en el periodo.
  async getRaasReport(period: ReportPeriod): Promise<RaasReport> {
    const normalizedPeriod = validateReportPeriod(period);
    const sourceRows =
      await this.purchaseRequestRepository.findRaasReportRows(normalizedPeriod);
    return buildRaasReport(normalizedPeriod, sourceRows);
  }

  // Captura manual del RAAS de cualquier solicitud, en cualquier estado (RA-03).
  async saveRaasEntry(
    purchaseRequestId: PurchaseRequestID,
    userId: string,
    raw: Record<string, unknown>,
  ): Promise<RaasEntry> {
    const entry = parseRaasEntry(raw);
    const saved = await this.purchaseRequestRepository.saveRaasEntry({
      purchaseRequestId,
      userId,
      entry,
    });
    if (!saved) {
      throw new PurchaseRequestNotFoundError(purchaseRequestId);
    }
    return await this.findRaasEntryOrFail(purchaseRequestId);
  }

  private async findRaasEntryOrFail(id: PurchaseRequestID): Promise<RaasEntry> {
    const entry = await this.purchaseRequestRepository.findRaasEntry(id);
    if (!entry) {
      throw new PurchaseRequestNotFoundError(id);
    }
    return entry;
  }

  private async findOrderOrFail(
    id: PurchaseRequestID,
    document: string,
  ): Promise<PurchaseOrderView> {
    const order = await this.purchaseOrderRepository.findByRequestId(id);
    if (!order) {
      throw new RequestDocumentNotAvailableError(
        `${document} está disponible cuando Recursos Materiales genera la orden de compra.`,
      );
    }
    return order;
  }

  // Decisión de Servicios Administrativos: cambia el estado y lo registra en
  // el historial como APROBADO.
  private async decideAsReview(
    input: FinalizeReviewInput,
    decide: (request: PurchaseRequest, locked: LockedRequestContext) => void,
  ): Promise<PurchaseRequestView> {
    const found = await this.purchaseRequestRepository.updateWithLock(
      input.purchaseRequestId,
      (request, locked) => {
        if (!REVIEW_VISIBLE_STATUSES.includes(request.status)) {
          throw new PurchaseRequestNotFoundError(input.purchaseRequestId);
        }

        const statusBefore = request.status;
        decide(request, locked);
        return {
          statusBefore,
          statusAfter: request.status,
          decision: 'APROBADO',
          userId: input.userId,
          justification: input.justification,
        };
      },
    );

    if (!found) {
      throw new PurchaseRequestNotFoundError(input.purchaseRequestId);
    }

    return await this.getInboxItem(
      'review',
      input.userId,
      input.purchaseRequestId,
    );
  }
}
