import { Module } from '@nestjs/common';
import { PurchaseRequestController } from './infrastructure/controllers/purchase-request.controller';
import { PurchaseRequestLogic } from './business/purchase-request.logic';
import {
  PurchaseRequestLogicI,
  PurchaseRequestRepositoryI,
} from './business/purchase-request.ports';
import { PurchaseRequestRepository } from './infrastructure/mariadb/purchase-request.repository';
import { PurchaseRequestXlsx } from './infrastructure/xlsx/purchase-request.xlsx';
import { PurchaseRequestReverseXlsx } from './infrastructure/xlsx/purchase-request-reverse.xlsx';
import { RaasReportXlsx } from './infrastructure/xlsx/raas-report.xlsx';
import { MariaDbModule } from './mariadb.module';
import { PurchaseOrderModule } from './purchase-order.module';
import { ViewerModule } from './viewer.module';

@Module({
  imports: [MariaDbModule, PurchaseOrderModule, ViewerModule],
  controllers: [PurchaseRequestController],
  providers: [
    { provide: PurchaseRequestLogicI, useClass: PurchaseRequestLogic },
    {
      provide: PurchaseRequestRepositoryI,
      useClass: PurchaseRequestRepository,
    },
    PurchaseRequestXlsx,
    PurchaseRequestReverseXlsx,
    RaasReportXlsx,
  ],
  exports: [PurchaseRequestLogicI, PurchaseRequestRepositoryI],
})
export class PurchaseRequestModule {}
