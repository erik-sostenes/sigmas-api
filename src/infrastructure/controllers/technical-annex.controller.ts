import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  StreamableFile,
  UseFilters,
  UseGuards,
} from '@nestjs/common';
import { ROLE } from '../../business/role-codes';
import type { Viewer } from '../../business/viewer.model';
import {
  TechnicalAnnexLogicI,
  type ConsolidatedTechnicalAnnexView,
  type PaginatedTechnicalAnnexes,
  type TechnicalAnnexDetailView,
} from '../../business/technical-annex.ports';
import {
  ConsolidatedTechnicalAnnexDto,
  CreateTechnicalAnnexDto,
  ListTechnicalAnnexesQueryDto,
  UpdateTechnicalAnnexDto,
} from './technical-annex.dto';
import { TechnicalAnnexXlsx } from '../xlsx/technical-annex.xlsx';
import { XLSX_MIME_TYPE, attachmentDisposition } from '../xlsx/xlsx-layout';
import { TechnicalAnnexExceptionFilter } from './technical-annex-exception.filter';
import { ClerkAuthGuard } from './guards/clerk-auth.guard';
import { CurrentViewer, RequireRole, RolesGuard } from './guards/roles.guard';

@Controller('api/v1/technical-annexes')
@UseGuards(ClerkAuthGuard, RolesGuard)
@RequireRole(ROLE.RECURSOS_MATERIALES)
@UseFilters(TechnicalAnnexExceptionFilter)
export class TechnicalAnnexController {
  constructor(
    private readonly technicalAnnexLogic: TechnicalAnnexLogicI,
    private readonly technicalAnnexXlsx: TechnicalAnnexXlsx,
  ) {}

  @Get()
  @HttpCode(HttpStatus.OK)
  async list(
    @Query() query: ListTechnicalAnnexesQueryDto,
  ): Promise<PaginatedTechnicalAnnexes> {
    return await this.technicalAnnexLogic.list({
      status: query.status,
      statusGroup: query.statusGroup,
      search: query.search?.trim() || undefined,
      startDate: query.startDate,
      endDate: query.endDate,
      page: query.page ?? 1,
      limit: query.limit ?? 10,
    });
  }

  @Post('consolidated-preview')
  @HttpCode(HttpStatus.OK)
  async consolidatedPreview(
    @CurrentViewer() viewer: Viewer,
    @Body() dto: ConsolidatedTechnicalAnnexDto,
  ): Promise<ConsolidatedTechnicalAnnexView> {
    return await this.technicalAnnexLogic.getConsolidated(
      dto.ids,
      viewer.userId,
    );
  }

  @Post('consolidated-xlsx')
  @HttpCode(HttpStatus.OK)
  async downloadConsolidatedXlsx(
    @CurrentViewer() viewer: Viewer,
    @Body() dto: ConsolidatedTechnicalAnnexDto,
  ): Promise<StreamableFile> {
    const consolidated = await this.technicalAnnexLogic.getConsolidated(
      dto.ids,
      viewer.userId,
    );
    const file = await this.technicalAnnexXlsx.buildConsolidated(consolidated);
    return new StreamableFile(file, {
      type: XLSX_MIME_TYPE,
      disposition: attachmentDisposition('anexo-tecnico-consolidado.xlsx'),
    });
  }

  @Get(':id')
  @RequireRole(ROLE.RECURSOS_MATERIALES, ROLE.SERVICIOS_ADMINISTRATIVOS)
  @HttpCode(HttpStatus.OK)
  async getById(
    @CurrentViewer() viewer: Viewer,
    @Param('id', new ParseUUIDPipe()) id: string,
  ): Promise<TechnicalAnnexDetailView> {
    const inbox = viewer.roleCodes.includes(ROLE.RECURSOS_MATERIALES)
      ? 'resources'
      : 'review';
    return await this.technicalAnnexLogic.getById(id, viewer.userId, inbox);
  }

  // Formato oficial en Excel (AT-19). Reutiliza getById: mismos permisos y 404.
  @Get(':id/xlsx')
  @HttpCode(HttpStatus.OK)
  async downloadXlsx(
    @CurrentViewer() viewer: Viewer,
    @Param('id', new ParseUUIDPipe()) id: string,
  ): Promise<StreamableFile> {
    const annex = await this.technicalAnnexLogic.getById(id, viewer.userId);
    const file = await this.technicalAnnexXlsx.build(annex);
    return new StreamableFile(file, {
      type: XLSX_MIME_TYPE,
      disposition: attachmentDisposition(
        `anexo-tecnico-${annex.request.folio}.xlsx`,
      ),
    });
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async create(
    @CurrentViewer() viewer: Viewer,
    @Body() dto: CreateTechnicalAnnexDto,
  ): Promise<TechnicalAnnexDetailView> {
    return await this.technicalAnnexLogic.create(viewer.userId, dto);
  }

  @Put(':id')
  @HttpCode(HttpStatus.OK)
  async update(
    @CurrentViewer() viewer: Viewer,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateTechnicalAnnexDto,
  ): Promise<TechnicalAnnexDetailView> {
    return await this.technicalAnnexLogic.update(id, viewer.userId, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async delete(@Param('id', new ParseUUIDPipe()) id: string): Promise<void> {
    await this.technicalAnnexLogic.delete(id);
  }
}
