import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  StreamableFile,
  UseFilters,
  UseGuards,
} from '@nestjs/common';
import type { Provider } from '../../business/provider.model';
import type { ProviderEvaluationReport } from '../../business/provider-evaluation-report';
import { ProviderLogicI } from '../../business/provider.ports';
import { ROLE } from '../../business/role-codes';
import { ProviderEvaluationReportXlsx } from '../xlsx/provider-evaluation-report.xlsx';
import { XLSX_MIME_TYPE, attachmentDisposition } from '../xlsx/xlsx-layout';
import { ClerkAuthGuard } from './guards/clerk-auth.guard';
import { RequireRole, RolesGuard } from './guards/roles.guard';
import {
  CreateProviderDto,
  ProviderQueryDto,
  UpdateProviderDto,
} from './provider.dto';
import { ProviderExceptionFilter } from './provider-exception.filter';
import { ReportPeriodQueryDto } from './report-period.dto';
import { ReportPeriodExceptionFilter } from './report-period-exception.filter';

@Controller('api/v1/providers')
@UseGuards(ClerkAuthGuard, RolesGuard)
@UseFilters(ProviderExceptionFilter, ReportPeriodExceptionFilter)
@RequireRole(ROLE.RECURSOS_MATERIALES)
export class ProviderController {
  constructor(
    private readonly providerLogic: ProviderLogicI,
    private readonly evaluationReportXlsx: ProviderEvaluationReportXlsx,
  ) {}

  @Get()
  @HttpCode(HttpStatus.OK)
  async getProviders(@Query() query: ProviderQueryDto): Promise<Provider[]> {
    return await this.providerLogic.getProviders({
      activeOnly: query.active !== false,
      search: query.search,
    });
  }

  @Get('evaluation-report')
  @HttpCode(HttpStatus.OK)
  async getEvaluationReport(
    @Query() query: ReportPeriodQueryDto,
  ): Promise<ProviderEvaluationReport> {
    return await this.providerLogic.getEvaluationReport({
      startDate: query.startDate,
      endDate: query.endDate,
    });
  }

  @Get('evaluation-report/xlsx')
  @HttpCode(HttpStatus.OK)
  async downloadEvaluationReportXlsx(
    @Query() query: ReportPeriodQueryDto,
  ): Promise<StreamableFile> {
    const report = await this.providerLogic.getEvaluationReport({
      startDate: query.startDate,
      endDate: query.endDate,
    });
    const file = await this.evaluationReportXlsx.build(report);
    return new StreamableFile(file, {
      type: XLSX_MIME_TYPE,
      disposition: attachmentDisposition(
        `reporte-evaluacion-proveedores-${report.startDate}_${report.endDate}.xlsx`,
      ),
    });
  }

  @Get(':id')
  @HttpCode(HttpStatus.OK)
  async getProviderById(
    @Param('id', ParseIntPipe) id: number,
  ): Promise<Provider> {
    return await this.providerLogic.getProviderById(id);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async createProvider(@Body() dto: CreateProviderDto): Promise<Provider> {
    return await this.providerLogic.createProvider({
      rfc: dto.rfc,
      name: dto.name,
      phone: dto.phone,
      email: dto.email,
      bank: dto.bank,
      clabe: dto.clabe,
      taxAddress: dto.taxAddress,
    });
  }

  @Patch(':id')
  @HttpCode(HttpStatus.OK)
  async updateProvider(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateProviderDto,
  ): Promise<Provider> {
    return await this.providerLogic.updateProvider(id, {
      rfc: dto.rfc,
      name: dto.name,
      isActive: dto.isActive,
      phone: dto.phone,
      email: dto.email,
      bank: dto.bank,
      clabe: dto.clabe,
      taxAddress: dto.taxAddress,
    });
  }
}
