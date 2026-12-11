import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  StreamableFile,
  UseFilters,
  UseGuards,
} from '@nestjs/common';
import { ROLE } from '../../business/role-codes';
import type { Viewer } from '../../business/viewer.model';
import {
  PurchaseOrderLogicI,
  type PurchaseOrderForRequestView,
  type PurchaseOrderView,
} from '../../business/purchase-order.ports';
import { CreatePurchaseOrderDto } from './purchase-order.dto';
import { PurchaseOrderExceptionFilter } from './purchase-order-exception.filter';
import { PurchaseOrderXlsx } from '../xlsx/purchase-order.xlsx';
import { XLSX_MIME_TYPE, attachmentDisposition } from '../xlsx/xlsx-layout';
import { ClerkAuthGuard } from './guards/clerk-auth.guard';
import { CurrentViewer, RequireRole, RolesGuard } from './guards/roles.guard';

@Controller('api/v1/purchase-orders')
@UseGuards(ClerkAuthGuard, RolesGuard)
@RequireRole(ROLE.RECURSOS_MATERIALES)
@UseFilters(PurchaseOrderExceptionFilter)
export class PurchaseOrderController {
  constructor(
    private readonly purchaseOrderLogic: PurchaseOrderLogicI,
    private readonly purchaseOrderXlsx: PurchaseOrderXlsx,
  ) {}

  // La orden ya generada o, si no existe, el borrador para el diálogo.
  @Get('request/:purchaseRequestId')
  @HttpCode(HttpStatus.OK)
  async getForRequest(
    @Param('purchaseRequestId', new ParseUUIDPipe()) purchaseRequestId: string,
  ): Promise<PurchaseOrderForRequestView> {
    return await this.purchaseOrderLogic.getForRequest(purchaseRequestId);
  }

  @Get(':id')
  @HttpCode(HttpStatus.OK)
  async getById(
    @Param('id', new ParseUUIDPipe()) id: string,
  ): Promise<PurchaseOrderView> {
    return await this.purchaseOrderLogic.getById(id);
  }

  @Get(':id/xlsx')
  @HttpCode(HttpStatus.OK)
  async downloadXlsx(
    @Param('id', new ParseUUIDPipe()) id: string,
  ): Promise<StreamableFile> {
    const order = await this.purchaseOrderLogic.getById(id);
    const file = await this.purchaseOrderXlsx.build(order);
    return new StreamableFile(file, {
      type: XLSX_MIME_TYPE,
      disposition: attachmentDisposition(
        `orden-de-compra-${order.procedureNumber}.xlsx`,
      ),
    });
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async create(
    @CurrentViewer() viewer: Viewer,
    @Body() dto: CreatePurchaseOrderDto,
  ): Promise<PurchaseOrderView> {
    return await this.purchaseOrderLogic.create(viewer.userId, dto);
  }
}
