import { Injectable } from '@nestjs/common';
import { MariaDBRepository } from './mariadb.repository';
import { BudgetItem } from '../../business/budget-item.model';
import { BudgetItemRepositoryI } from '../../business/budget-item.ports';

type BudgetItemRow = {
  id: number;
  code: string;
  name: string;
};

@Injectable()
export class BudgetItemMariaDBRepository
  extends MariaDBRepository<BudgetItem>
  implements BudgetItemRepositoryI
{
  async findAll(): Promise<BudgetItem[]> {
    return this.searchMany(
      `SELECT id, code, name
       FROM budget_items
       ORDER BY code ASC`,
    );
  }

  protected toDomain(row: BudgetItemRow): BudgetItem {
    return {
      id: Number(row.id),
      code: row.code,
      name: row.name,
    };
  }
}
