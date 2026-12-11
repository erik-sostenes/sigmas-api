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
  ComparativeChartLogicI,
  type ComparativeChartDetailView,
  type PaginatedComparativeCharts,
} from '../../business/comparative-chart.ports';
import {
  CreateComparativeChartDto,
  ListComparativeChartsQueryDto,
  UpdateComparativeChartDto,
} from './comparative-chart.dto';
import { ComparativeChartExceptionFilter } from './comparative-chart-exception.filter';
import { ComparativeChartXlsx } from '../xlsx/comparative-chart.xlsx';
import { XLSX_MIME_TYPE, attachmentDisposition } from '../xlsx/xlsx-layout';
import { ClerkAuthGuard } from './guards/clerk-auth.guard';
import { CurrentViewer, RequireRole, RolesGuard } from './guards/roles.guard';

@Controller('api/v1/comparative-charts')
@UseGuards(ClerkAuthGuard, RolesGuard)
@RequireRole(ROLE.RECURSOS_MATERIALES)
@UseFilters(ComparativeChartExceptionFilter)
export class ComparativeChartController {
  constructor(
    private readonly comparativeChartLogic: ComparativeChartLogicI,
    private readonly comparativeChartXlsx: ComparativeChartXlsx,
  ) {}

  @Get()
  @HttpCode(HttpStatus.OK)
  async list(
    @Query() query: ListComparativeChartsQueryDto,
  ): Promise<PaginatedComparativeCharts> {
    return await this.comparativeChartLogic.list({
      status: query.status,
      statusGroup: query.statusGroup,
      search: query.search?.trim() || undefined,
      page: query.page ?? 1,
      limit: query.limit ?? 10,
    });
  }

  @Get(':id')
  @RequireRole(ROLE.RECURSOS_MATERIALES, ROLE.SERVICIOS_ADMINISTRATIVOS)
  @HttpCode(HttpStatus.OK)
  async getById(
    @CurrentViewer() viewer: Viewer,
    @Param('id', new ParseUUIDPipe()) id: string,
  ): Promise<ComparativeChartDetailView> {
    const inbox = viewer.roleCodes.includes(ROLE.RECURSOS_MATERIALES)
      ? 'resources'
      : 'review';
    return await this.comparativeChartLogic.getById(id, viewer.userId, inbox);
  }

  // Formato oficial en Excel (CC-29). Reutiliza getById: mismos permisos y 404.
  @Get(':id/xlsx')
  @HttpCode(HttpStatus.OK)
  async downloadXlsx(
    @CurrentViewer() viewer: Viewer,
    @Param('id', new ParseUUIDPipe()) id: string,
  ): Promise<StreamableFile> {
    const chart = await this.comparativeChartLogic.getById(id, viewer.userId);
    const file = await this.comparativeChartXlsx.build(chart);
    return new StreamableFile(file, {
      type: XLSX_MIME_TYPE,
      disposition: attachmentDisposition(
        `cuadro-comparativo-${chart.request.folio}.xlsx`,
      ),
    });
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async create(
    @CurrentViewer() viewer: Viewer,
    @Body() dto: CreateComparativeChartDto,
  ): Promise<ComparativeChartDetailView> {
    return await this.comparativeChartLogic.create(viewer.userId, dto);
  }

  @Put(':id')
  @HttpCode(HttpStatus.OK)
  async update(
    @CurrentViewer() viewer: Viewer,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateComparativeChartDto,
  ): Promise<ComparativeChartDetailView> {
    return await this.comparativeChartLogic.update(id, viewer.userId, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async delete(@Param('id', new ParseUUIDPipe()) id: string): Promise<void> {
    await this.comparativeChartLogic.delete(id);
  }
}
