import { Injectable } from '@nestjs/common';
import { MariaDBRepository } from './mariadb.repository';
import { IsoStandard } from '../../business/iso.model';
import { IsoRepositoryI } from '../../business/iso.ports';

type IsoRow = {
  id: number;
  name: string;
};

@Injectable()
export class IsoMariaDBRepository
  extends MariaDBRepository<IsoStandard>
  implements IsoRepositoryI
{
  async findAll(): Promise<IsoStandard[]> {
    return this.searchMany(
      `SELECT id, name
       FROM isos
       ORDER BY id ASC`,
    );
  }

  protected toDomain(row: IsoRow): IsoStandard {
    return {
      id: Number(row.id),
      name: row.name,
    };
  }
}
