import { Injectable } from '@nestjs/common';
import { MariaDBRepository } from './mariadb.repository';
import { MeasurementUnit } from '../../business/measurement-unit.model';
import { MeasurementUnitRepositoryI } from '../../business/measurement-unit.ports';

type MeasurementUnitRow = {
  id: number;
  name: string;
};

@Injectable()
export class MeasurementUnitMariaDBRepository
  extends MariaDBRepository<MeasurementUnit>
  implements MeasurementUnitRepositoryI
{
  async findAll(): Promise<MeasurementUnit[]> {
    return this.searchMany(
      `SELECT id, name
       FROM measurement_units
       ORDER BY id ASC`,
    );
  }

  protected toDomain(row: MeasurementUnitRow): MeasurementUnit {
    return {
      id: Number(row.id),
      name: row.name,
    };
  }
}
