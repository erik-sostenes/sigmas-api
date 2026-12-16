import { Injectable } from '@nestjs/common';
import { MariaDBRepository } from './mariadb.repository';
import { FundingSourceRepositoryI } from '../../business/funding-source.ports';
import { FundingSource } from '../../business/funding-source.model';

type FundingSourceRow = {
  id: number;
  code: string;
  name: string;
};

@Injectable()
export class FundingSourceMariaDBRepository
  extends MariaDBRepository<FundingSource>
  implements FundingSourceRepositoryI
{
  async findAll(): Promise<FundingSource[]> {
    return this.searchMany(
      `SELECT id, code, name
       FROM funding_sources
       ORDER BY code ASC`,
    );
  }

  protected toDomain(row: FundingSourceRow): FundingSource {
    return {
      id: Number(row.id),
      code: row.code,
      name: row.name,
    };
  }
}
