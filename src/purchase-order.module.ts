import { Module } from '@nestjs/common';
import { MariaDbModule } from './mariadb.module';
import { ViewerModule } from './viewer.module';
import { PurchaseOrderController } from './infrastructure/controllers/purchase-order.controller';
import { PurchaseOrderLogic } from './business/purchase-order.logic';
import {
  PurchaseOrderLogicI,
  PurchaseOrderRepositoryI,
} from './business/purchase-order.ports';
import { PurchaseOrderRepository } from './infrastructure/mariadb/purchase-order.repository';
import { PurchaseOrderXlsx } from './infrastructure/xlsx/purchase-order.xlsx';

@Module({
  imports: [MariaDbModule, ViewerModule],
  controllers: [PurchaseOrderController],
  providers: [
    { provide: PurchaseOrderLogicI, useClass: PurchaseOrderLogic },
    { provide: PurchaseOrderRepositoryI, useClass: PurchaseOrderRepository },
    PurchaseOrderXlsx,
  ],
  exports: [PurchaseOrderRepositoryI],
})
export class PurchaseOrderModule {}
