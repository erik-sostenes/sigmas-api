import { Module } from '@nestjs/common';
import { MariaDbModule } from './mariadb.module';
import { ViewerModule } from './viewer.module';
import { PurchaseRequestModule } from './purchase-request.module';
import { TechnicalAnnexController } from './infrastructure/controllers/technical-annex.controller';
import { TechnicalAnnexLogic } from './business/technical-annex.logic';
import {
  TechnicalAnnexLogicI,
  TechnicalAnnexRepositoryI,
} from './business/technical-annex.ports';
import { TechnicalAnnexRepository } from './infrastructure/mariadb/technical-annex.repository';

@Module({
  imports: [MariaDbModule, ViewerModule, PurchaseRequestModule],
  controllers: [TechnicalAnnexController],
  providers: [
    { provide: TechnicalAnnexLogicI, useClass: TechnicalAnnexLogic },
    {
      provide: TechnicalAnnexRepositoryI,
      useClass: TechnicalAnnexRepository,
    },
  ],
})
export class TechnicalAnnexModule {}
