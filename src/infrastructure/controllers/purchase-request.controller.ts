import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  StreamableFile,
  UseFilters,
  UseGuards,
} from '@nestjs/common';
import {
  type InboxFilters,
  type InboxSummary,
  type PaginatedPurchaseRequests,
  type PurchaseRequestView,
  type SegmentRequestResult,
  PurchaseRequestLogicI,
} from '../../business/purchase-request.ports';
import { PurchaseRequest } from '../../business/purchase-request.model';
import { RequestComponent } from '../../business/request-component.model';
import { ProductItem } from '../../business/product-item.model';
import type { PurchaseOrderView } from '../../business/purchase-order.ports';
import type { RaasEntry } from '../../business/raas-entry';
import type { RaasReport } from '../../business/raas-report';
import type { RequestForm } from '../../business/request-form';
import type { RequestReverseForm } from '../../business/request-reverse-form';
import { ROLE } from '../../business/role-codes';
import type { Viewer } from '../../business/viewer.model';
import {
  AssignPurchaseTypeDto,
  CreatePurchaseRequestDto,
  InboxQueryDto,
  LeaderDecisionDto,
  LeaderInboxQueryDto,
  ResourcesInboxQueryDto,
  SaveCounterPurchaseDto,
  SegmentPurchaseRequestDto,
  RegisterFinalAwardDto,
  SendToSufficiencyDto,
  SufficiencyDecisionDto,
  FinalSufficiencyDecisionDto,
  ResourcesRejectDto,
  FinalizeReviewDto,
  SaveRaasEntryDto,
} from './purchase-request.dto';
import { PurchaseRequestExceptionFilter } from './domain-exception.filter';
import { ReportPeriodQueryDto } from './report-period.dto';
import { ReportPeriodExceptionFilter } from './report-period-exception.filter';
import { PurchaseRequestXlsx } from '../xlsx/purchase-request.xlsx';
import { PurchaseRequestReverseXlsx } from '../xlsx/purchase-request-reverse.xlsx';
import {
  RaasReportXlsx,
  type RaasSheetPreview,
} from '../xlsx/raas-report.xlsx';
import { XLSX_MIME_TYPE, attachmentDisposition } from '../xlsx/xlsx-layout';
import { ClerkAuthGuard } from './guards/clerk-auth.guard';
import { CurrentViewer, RequireRole, RolesGuard } from './guards/roles.guard';

const toInboxFilters = (
  query: LeaderInboxQueryDto & ResourcesInboxQueryDto,
): InboxFilters => {
  const search = query.search?.trim();
  return {
    status: query.status,
    statusGroup: query.statusGroup,
    search: search ? search : undefined,
    leaderStatus: query.leaderStatus,
    unclassified: query.unclassified,
    purchaseTypes: query.purchaseTypes,
    excludeRejected: query.excludeRejected,
    page: query.page ?? 1,
    limit: query.limit ?? 10,
  };
};

// Una ruta por sección del front, cada una con su rol (docs/BUSINESS_RULES.md, sección 6).
// El usuario siempre sale del token; el cliente no manda nada que amplíe lo que ve.
@Controller('api/v1/purchase-requests')
@UseGuards(ClerkAuthGuard, RolesGuard)
@UseFilters(PurchaseRequestExceptionFilter, ReportPeriodExceptionFilter)
export class PurchaseRequestController {
  constructor(
    private readonly purchaseRequestLogic: PurchaseRequestLogicI,
    private readonly purchaseRequestXlsx: PurchaseRequestXlsx,
    private readonly purchaseRequestReverseXlsx: PurchaseRequestReverseXlsx,
    private readonly raasReportXlsx: RaasReportXlsx,
  ) {}

  // ==========================================
  // Solicitante: las que creó
  // ==========================================

  @Get('mine')
  @RequireRole(ROLE.SOLICITANTE)
  @HttpCode(HttpStatus.OK)
  async listMine(
    @CurrentViewer() viewer: Viewer,
    @Query() query: InboxQueryDto,
  ): Promise<PaginatedPurchaseRequests> {
    return await this.purchaseRequestLogic.listInbox(
      'mine',
      viewer.userId,
      toInboxFilters(query),
    );
  }

  // Antes de 'mine/:id': si no, 'summary' se interpretaría como id.
  @Get('mine/summary')
  @RequireRole(ROLE.SOLICITANTE)
  @HttpCode(HttpStatus.OK)
  async summaryMine(@CurrentViewer() viewer: Viewer): Promise<InboxSummary> {
    return await this.purchaseRequestLogic.getInboxSummary(
      'mine',
      viewer.userId,
    );
  }

  @Get('mine/:id')
  @RequireRole(ROLE.SOLICITANTE)
  @HttpCode(HttpStatus.OK)
  async getMine(
    @CurrentViewer() viewer: Viewer,
    @Param('id', new ParseUUIDPipe()) id: string,
  ): Promise<PurchaseRequestView> {
    return await this.purchaseRequestLogic.getInboxItem(
      'mine',
      viewer.userId,
      id,
    );
  }

  // Datos de la página 1 para la vista previa; son los mismos del Excel.
  @Get('mine/:id/form')
  @RequireRole(ROLE.SOLICITANTE)
  @HttpCode(HttpStatus.OK)
  async getMineForm(
    @CurrentViewer() viewer: Viewer,
    @Param('id', new ParseUUIDPipe()) id: string,
  ): Promise<RequestForm> {
    return await this.purchaseRequestLogic.getRequestForm(
      'mine',
      viewer.userId,
      id,
    );
  }

  // Página 1 de la solicitud, para recabar firmas (sección 14.1).
  @Get('mine/:id/xlsx')
  @RequireRole(ROLE.SOLICITANTE)
  @HttpCode(HttpStatus.OK)
  async downloadMineXlsx(
    @CurrentViewer() viewer: Viewer,
    @Param('id', new ParseUUIDPipe()) id: string,
  ): Promise<StreamableFile> {
    const form = await this.purchaseRequestLogic.getRequestForm(
      'mine',
      viewer.userId,
      id,
    );
    const file = await this.purchaseRequestXlsx.build(form);
    return new StreamableFile(file, {
      type: XLSX_MIME_TYPE,
      disposition: attachmentDisposition(`solicitud-${form.folio}.xlsx`),
    });
  }

  // Datos del reverso para la vista previa; son los mismos del Excel.
  @Get('mine/:id/reverse')
  @RequireRole(ROLE.SOLICITANTE)
  @HttpCode(HttpStatus.OK)
  async getMineReverseForm(
    @CurrentViewer() viewer: Viewer,
    @Param('id', new ParseUUIDPipe()) id: string,
  ): Promise<RequestReverseForm> {
    return await this.purchaseRequestLogic.getReverseForm(
      'mine',
      viewer.userId,
      id,
    );
  }

  // Página 2 (reverso), cuando ya existe la orden de compra (sección 14.1).
  @Get('mine/:id/reverse/xlsx')
  @RequireRole(ROLE.SOLICITANTE)
  @HttpCode(HttpStatus.OK)
  async downloadMineReverseXlsx(
    @CurrentViewer() viewer: Viewer,
    @Param('id', new ParseUUIDPipe()) id: string,
  ): Promise<StreamableFile> {
    const form = await this.purchaseRequestLogic.getReverseForm(
      'mine',
      viewer.userId,
      id,
    );
    const file = await this.purchaseRequestReverseXlsx.build(form);
    return new StreamableFile(file, {
      type: XLSX_MIME_TYPE,
      disposition: attachmentDisposition(
        `solicitud-${form.folio}-reverso.xlsx`,
      ),
    });
  }

  @Put('mine/:id')
  @RequireRole(ROLE.SOLICITANTE)
  @HttpCode(HttpStatus.OK)
  async resubmitMine(
    @CurrentViewer() viewer: Viewer,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: CreatePurchaseRequestDto,
  ): Promise<PurchaseRequestView> {
    const request = this.buildDomainRequest(viewer.userId, dto);
    return await this.purchaseRequestLogic.resubmit(id, viewer.userId, request);
  }

  // ==========================================
  // Líder de actividad: las que tienen filas suyas (solo ve sus filas)
  // ==========================================

  @Get('leader')
  @RequireRole(ROLE.LIDER_ACTIVIDAD)
  @HttpCode(HttpStatus.OK)
  async listLeader(
    @CurrentViewer() viewer: Viewer,
    @Query() query: LeaderInboxQueryDto,
  ): Promise<PaginatedPurchaseRequests> {
    return await this.purchaseRequestLogic.listInbox(
      'leader',
      viewer.userId,
      toInboxFilters(query),
    );
  }

  // Antes de 'leader/:id': si no, 'summary' se interpretaría como id.
  @Get('leader/summary')
  @RequireRole(ROLE.LIDER_ACTIVIDAD)
  @HttpCode(HttpStatus.OK)
  async summaryLeader(@CurrentViewer() viewer: Viewer): Promise<InboxSummary> {
    return await this.purchaseRequestLogic.getInboxSummary(
      'leader',
      viewer.userId,
    );
  }

  @Get('leader/:id')
  @RequireRole(ROLE.LIDER_ACTIVIDAD)
  @HttpCode(HttpStatus.OK)
  async getLeader(
    @CurrentViewer() viewer: Viewer,
    @Param('id', new ParseUUIDPipe()) id: string,
  ): Promise<PurchaseRequestView> {
    return await this.purchaseRequestLogic.getInboxItem(
      'leader',
      viewer.userId,
      id,
    );
  }

  // El líder aprueba o rechaza una de sus filas. Si rechaza, la solicitud completa
  // pasa a RECHAZA_LIDER; cuando todas las filas están aprobadas, a APRUEBA_LIDER.
  @Post('leader/:id/rows/:rowId/decision')
  @RequireRole(ROLE.LIDER_ACTIVIDAD)
  @HttpCode(HttpStatus.OK)
  async decideAsLeader(
    @CurrentViewer() viewer: Viewer,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Param('rowId', new ParseUUIDPipe()) rowId: string,
    @Body() dto: LeaderDecisionDto,
  ): Promise<PurchaseRequestView> {
    return await this.purchaseRequestLogic.decideAsLeader({
      purchaseRequestId: id,
      requestComponentId: rowId,
      leaderId: viewer.userId,
      decision: dto.decision,
      justification: dto.justification,
    });
  }

  // ==========================================
  // Suficiencia presupuestal: desde APRUEBA_LIDER
  // ==========================================

  @Get('sufficiency')
  @RequireRole(ROLE.SUFICIENCIA_PRESUPUESTAL)
  @HttpCode(HttpStatus.OK)
  async listSufficiency(
    @CurrentViewer() viewer: Viewer,
    @Query() query: InboxQueryDto,
  ): Promise<PaginatedPurchaseRequests> {
    return await this.purchaseRequestLogic.listInbox(
      'sufficiency',
      viewer.userId,
      toInboxFilters(query),
    );
  }

  // Antes de 'sufficiency/:id': si no, 'summary' se interpretaría como id.
  @Get('sufficiency/summary')
  @RequireRole(ROLE.SUFICIENCIA_PRESUPUESTAL)
  @HttpCode(HttpStatus.OK)
  async summarySufficiency(
    @CurrentViewer() viewer: Viewer,
  ): Promise<InboxSummary> {
    return await this.purchaseRequestLogic.getInboxSummary(
      'sufficiency',
      viewer.userId,
    );
  }

  @Get('sufficiency/:id')
  @RequireRole(ROLE.SUFICIENCIA_PRESUPUESTAL)
  @HttpCode(HttpStatus.OK)
  async getSufficiency(
    @CurrentViewer() viewer: Viewer,
    @Param('id', new ParseUUIDPipe()) id: string,
  ): Promise<PurchaseRequestView> {
    return await this.purchaseRequestLogic.getInboxItem(
      'sufficiency',
      viewer.userId,
      id,
    );
  }

  // Primera revisión, con el monto estimado: solo aplica en APRUEBA_LIDER.
  @Post('sufficiency/:id/decision')
  @RequireRole(ROLE.SUFICIENCIA_PRESUPUESTAL)
  @HttpCode(HttpStatus.OK)
  async decideAsSufficiency(
    @CurrentViewer() viewer: Viewer,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: SufficiencyDecisionDto,
  ): Promise<PurchaseRequestView> {
    return await this.purchaseRequestLogic.decideAsSufficiency({
      purchaseRequestId: id,
      userId: viewer.userId,
      decision: dto.decision,
      justification: dto.justification,
    });
  }

  // Segunda revisión, con los montos finales: solo aplica en PENDIENTE_APROBACION_SUFICIENCIA.
  @Post('sufficiency/:id/final-decision')
  @RequireRole(ROLE.SUFICIENCIA_PRESUPUESTAL)
  @HttpCode(HttpStatus.OK)
  async decideFinalAsSufficiency(
    @CurrentViewer() viewer: Viewer,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: FinalSufficiencyDecisionDto,
  ): Promise<PurchaseRequestView> {
    return await this.purchaseRequestLogic.decideFinalAsSufficiency({
      purchaseRequestId: id,
      userId: viewer.userId,
      decision: dto.decision,
      justification: dto.justification,
    });
  }

  // ==========================================
  // Recursos materiales: desde AUTORIZA_SUFICIENCIA
  // ==========================================

  @Get('resources')
  @RequireRole(ROLE.RECURSOS_MATERIALES)
  @HttpCode(HttpStatus.OK)
  async listResources(
    @CurrentViewer() viewer: Viewer,
    @Query() query: ResourcesInboxQueryDto,
  ): Promise<PaginatedPurchaseRequests> {
    return await this.purchaseRequestLogic.listInbox(
      'resources',
      viewer.userId,
      toInboxFilters(query),
    );
  }

  // Antes de 'resources/:id': si no, 'raas' se interpretaría como id.
  @Get('resources/raas')
  @RequireRole(ROLE.RECURSOS_MATERIALES)
  @HttpCode(HttpStatus.OK)
  async getRaasReport(
    @Query() query: ReportPeriodQueryDto,
  ): Promise<RaasReport> {
    return await this.purchaseRequestLogic.getRaasReport({
      startDate: query.startDate,
      endDate: query.endDate,
    });
  }

  @Get('resources/raas/preview')
  @RequireRole(ROLE.RECURSOS_MATERIALES)
  @HttpCode(HttpStatus.OK)
  async previewRaasReport(
    @Query() query: ReportPeriodQueryDto,
  ): Promise<RaasSheetPreview> {
    const report = await this.purchaseRequestLogic.getRaasReport({
      startDate: query.startDate,
      endDate: query.endDate,
    });
    return this.raasReportXlsx.preview(report);
  }

  @Get('resources/raas/xlsx')
  @RequireRole(ROLE.RECURSOS_MATERIALES)
  @HttpCode(HttpStatus.OK)
  async downloadRaasReportXlsx(
    @Query() query: ReportPeriodQueryDto,
  ): Promise<StreamableFile> {
    const report = await this.purchaseRequestLogic.getRaasReport({
      startDate: query.startDate,
      endDate: query.endDate,
    });
    const file = await this.raasReportXlsx.build(report);
    return new StreamableFile(file, {
      type: XLSX_MIME_TYPE,
      disposition: attachmentDisposition(
        `RAAS_${report.startDate}_${report.endDate}.xlsx`,
      ),
    });
  }

  // Antes de 'resources/:id': si no, 'summary' se interpretaría como id.
  @Get('resources/summary')
  @RequireRole(ROLE.RECURSOS_MATERIALES)
  @HttpCode(HttpStatus.OK)
  async summaryResources(
    @CurrentViewer() viewer: Viewer,
  ): Promise<InboxSummary> {
    return await this.purchaseRequestLogic.getInboxSummary(
      'resources',
      viewer.userId,
    );
  }

  @Get('resources/:id')
  @RequireRole(ROLE.RECURSOS_MATERIALES)
  @HttpCode(HttpStatus.OK)
  async getResources(
    @CurrentViewer() viewer: Viewer,
    @Param('id', new ParseUUIDPipe()) id: string,
  ): Promise<PurchaseRequestView> {
    return await this.purchaseRequestLogic.getInboxItem(
      'resources',
      viewer.userId,
      id,
    );
  }

  @Get('resources/:id/raas-entry')
  @RequireRole(ROLE.RECURSOS_MATERIALES)
  @HttpCode(HttpStatus.OK)
  async getRaasEntry(
    @Param('id', new ParseUUIDPipe()) id: string,
  ): Promise<RaasEntry> {
    return await this.purchaseRequestLogic.getRaasEntry(id);
  }

  @Put('resources/:id/raas-entry')
  @RequireRole(ROLE.RECURSOS_MATERIALES)
  @HttpCode(HttpStatus.OK)
  async saveRaasEntry(
    @CurrentViewer() viewer: Viewer,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: SaveRaasEntryDto,
  ): Promise<RaasEntry> {
    return await this.purchaseRequestLogic.saveRaasEntry(
      id,
      viewer.userId,
      dto.entry,
    );
  }

  @Patch('resources/:id/purchase-type')
  @RequireRole(ROLE.RECURSOS_MATERIALES)
  @HttpCode(HttpStatus.OK)
  async assignPurchaseType(
    @CurrentViewer() viewer: Viewer,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: AssignPurchaseTypeDto,
  ): Promise<PurchaseRequestView> {
    return await this.purchaseRequestLogic.assignPurchaseType({
      purchaseRequestId: id,
      userId: viewer.userId,
      purchaseType: dto.purchaseType,
    });
  }

  @Post('resources/:id/segment')
  @RequireRole(ROLE.RECURSOS_MATERIALES)
  @HttpCode(HttpStatus.CREATED)
  async segmentRequest(
    @CurrentViewer() viewer: Viewer,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: SegmentPurchaseRequestDto,
  ): Promise<SegmentRequestResult> {
    return await this.purchaseRequestLogic.segmentRequest({
      purchaseRequestId: id,
      userId: viewer.userId,
      productItemIds: dto.productItemIds,
    });
  }

  @Patch('resources/:id/counter-purchase')
  @RequireRole(ROLE.RECURSOS_MATERIALES)
  @HttpCode(HttpStatus.OK)
  async saveCounterPurchase(
    @CurrentViewer() viewer: Viewer,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: SaveCounterPurchaseDto,
  ): Promise<PurchaseRequestView> {
    return await this.purchaseRequestLogic.saveCounterPurchase({
      purchaseRequestId: id,
      userId: viewer.userId,
      awardedProviderId: dto.awardedProviderId,
      totalAmountFinal: dto.totalAmountFinal,
    });
  }

  @Post('resources/:id/send-to-sufficiency')
  @RequireRole(ROLE.RECURSOS_MATERIALES)
  @HttpCode(HttpStatus.OK)
  async sendToSufficiency(
    @CurrentViewer() viewer: Viewer,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: SendToSufficiencyDto,
  ): Promise<PurchaseRequestView> {
    return await this.purchaseRequestLogic.sendToSufficiency({
      purchaseRequestId: id,
      userId: viewer.userId,
      componentFinalAmounts: dto.componentFinalAmounts,
    });
  }

  // Invitación y Licitación: cierra la solicitud en FINALIZADA (IL-01).
  @Post('resources/:id/register-final')
  @RequireRole(ROLE.RECURSOS_MATERIALES)
  @HttpCode(HttpStatus.OK)
  async registerFinalAward(
    @CurrentViewer() viewer: Viewer,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: RegisterFinalAwardDto,
  ): Promise<PurchaseRequestView> {
    return await this.purchaseRequestLogic.registerFinalAward({
      purchaseRequestId: id,
      userId: viewer.userId,
      awardedProviderId: dto.awardedProviderId,
      finalSubtotal: dto.finalSubtotal,
      finalIva: dto.finalIva,
      componentFinalAmounts: dto.componentFinalAmounts,
    });
  }

  @Post('resources/:id/reject')
  @RequireRole(ROLE.RECURSOS_MATERIALES)
  @HttpCode(HttpStatus.OK)
  async rejectAsResources(
    @CurrentViewer() viewer: Viewer,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: ResourcesRejectDto,
  ): Promise<PurchaseRequestView> {
    return await this.purchaseRequestLogic.rejectAsResources({
      purchaseRequestId: id,
      userId: viewer.userId,
      justification: dto.justification,
    });
  }

  // ==========================================
  // Servicios administrativos ("Revisa"): autoriza la orden y finaliza
  // ==========================================

  @Get('review')
  @RequireRole(ROLE.SERVICIOS_ADMINISTRATIVOS)
  @HttpCode(HttpStatus.OK)
  async listReview(
    @CurrentViewer() viewer: Viewer,
    @Query() query: InboxQueryDto,
  ): Promise<PaginatedPurchaseRequests> {
    return await this.purchaseRequestLogic.listInbox(
      'review',
      viewer.userId,
      toInboxFilters(query),
    );
  }

  // Antes de 'review/:id': si no, 'summary' se interpretaría como id.
  @Get('review/summary')
  @RequireRole(ROLE.SERVICIOS_ADMINISTRATIVOS)
  @HttpCode(HttpStatus.OK)
  async summaryReview(@CurrentViewer() viewer: Viewer): Promise<InboxSummary> {
    return await this.purchaseRequestLogic.getInboxSummary(
      'review',
      viewer.userId,
    );
  }

  @Get('review/:id')
  @RequireRole(ROLE.SERVICIOS_ADMINISTRATIVOS)
  @HttpCode(HttpStatus.OK)
  async getReview(
    @CurrentViewer() viewer: Viewer,
    @Param('id', new ParseUUIDPipe()) id: string,
  ): Promise<PurchaseRequestView> {
    return await this.purchaseRequestLogic.getInboxItem(
      'review',
      viewer.userId,
      id,
    );
  }

  // Documentos en solo lectura para Servicios Administrativos (sección 14.1).
  @Get('review/:id/form')
  @RequireRole(ROLE.SERVICIOS_ADMINISTRATIVOS)
  @HttpCode(HttpStatus.OK)
  async getReviewForm(
    @CurrentViewer() viewer: Viewer,
    @Param('id', new ParseUUIDPipe()) id: string,
  ): Promise<RequestForm> {
    return await this.purchaseRequestLogic.getRequestForm(
      'review',
      viewer.userId,
      id,
    );
  }

  @Get('review/:id/reverse')
  @RequireRole(ROLE.SERVICIOS_ADMINISTRATIVOS)
  @HttpCode(HttpStatus.OK)
  async getReviewReverseForm(
    @CurrentViewer() viewer: Viewer,
    @Param('id', new ParseUUIDPipe()) id: string,
  ): Promise<RequestReverseForm> {
    return await this.purchaseRequestLogic.getReverseForm(
      'review',
      viewer.userId,
      id,
    );
  }

  @Get('review/:id/purchase-order')
  @RequireRole(ROLE.SERVICIOS_ADMINISTRATIVOS)
  @HttpCode(HttpStatus.OK)
  async getReviewPurchaseOrder(
    @CurrentViewer() viewer: Viewer,
    @Param('id', new ParseUUIDPipe()) id: string,
  ): Promise<PurchaseOrderView> {
    return await this.purchaseRequestLogic.getPurchaseOrderAsReview(
      viewer.userId,
      id,
    );
  }

  @Post('review/:id/authorize-purchase-order')
  @RequireRole(ROLE.SERVICIOS_ADMINISTRATIVOS)
  @HttpCode(HttpStatus.OK)
  async authorizePurchaseOrder(
    @CurrentViewer() viewer: Viewer,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: FinalizeReviewDto,
  ): Promise<PurchaseRequestView> {
    return await this.purchaseRequestLogic.authorizePurchaseOrderAsReview({
      purchaseRequestId: id,
      userId: viewer.userId,
      justification: dto?.justification,
    });
  }

  @Post('review/:id/finalize')
  @RequireRole(ROLE.SERVICIOS_ADMINISTRATIVOS)
  @HttpCode(HttpStatus.OK)
  async finalizeReview(
    @CurrentViewer() viewer: Viewer,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: FinalizeReviewDto,
  ): Promise<PurchaseRequestView> {
    return await this.purchaseRequestLogic.finalizeAsReview({
      purchaseRequestId: id,
      userId: viewer.userId,
      justification: dto?.justification,
    });
  }

  // ==========================================
  // Crear: el solicitante sale del token, nunca del body
  // ==========================================

  @Post()
  @RequireRole(ROLE.SOLICITANTE)
  @HttpCode(HttpStatus.CREATED)
  async create(
    @CurrentViewer() viewer: Viewer,
    @Body() dto: CreatePurchaseRequestDto,
  ): Promise<{ id: string }> {
    const request = this.buildDomainRequest(viewer.userId, dto);
    const id = await this.purchaseRequestLogic.create(request);

    return { id };
  }

  private buildDomainRequest(
    requesterId: string,
    dto: CreatePurchaseRequestDto,
  ): PurchaseRequest {
    const components = (dto.requestComponents ?? []).map((c) =>
      RequestComponent.create({
        componentId: c.componentId,
        activityId: c.activityId,
        fundingSourceId: c.fundingSourceId,
        estimatedAmount: c.estimatedAmount,
      }),
    );

    const items = (dto.productItems ?? []).map((i) =>
      ProductItem.create({
        budgetItemId: i.budgetItemId,
        measurementUnitId: i.measurementUnitId,
        quantity: i.quantity,
        description: i.description,
        estimatedAmount: i.estimatedAmount,
      }),
    );

    return PurchaseRequest.create({
      requestedBy: requesterId,
      justification: dto.justification,
      isoIds: dto.isoIds,
      requestComponents: components,
      productItems: items,
    });
  }
}
