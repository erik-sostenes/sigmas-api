import { Injectable } from '@nestjs/common';
import { MariaDBRepository, type Tx } from './mariadb.repository';
import { InvitationRepositoryI } from '../../business/invitation.ports';
import { Invitation } from '../../business/invitation.model';
import {
  InvitationActivityAlreadyHasLeaderError,
  InvitationComponentAlreadyHasLeaderError,
  InvitationComponentNotFoundError,
  InvitationRoleAlreadyOccupiedError,
} from '../../business/invitation.errors';
import { SINGLE_HOLDER_ROLES } from '../../business/role-codes';
@Injectable()
export class InvitationMariaDBRepository
  extends MariaDBRepository<Invitation>
  implements InvitationRepositoryI
{
  async save(invitation: Invitation): Promise<string> {
    if (invitation.id) {
      await this.execute(
        'UPDATE invitations SET clerk_invitation_id = ? WHERE id = ?',
        [invitation.clerkInvitationId, invitation.id],
      );
      return invitation.id;
    }

    return this.withTransaction(async (tx) => {
      const { activityIds, componentId, roleIds } = invitation;

      // Se bloquean las filas de los roles de titular único para que dos
      // invitaciones en paralelo no puedan llevarse el mismo rol.
      const singleHolderRoles = await this.executeOn(
        tx,
        `SELECT code, name FROM roles
          WHERE code IN (${this.placeholders([...SINGLE_HOLDER_ROLES])})
            AND id IN (${this.placeholders(roleIds)})
          ORDER BY id FOR UPDATE`,
        [...SINGLE_HOLDER_ROLES, ...roleIds],
      );
      for (const role of singleHolderRoles) {
        if (await this.isSingleHolderRoleTaken(role.code, tx)) {
          throw new InvitationRoleAlreadyOccupiedError(role.name);
        }
      }

      if (componentId !== null) {
        const [component] = await this.executeOn(
          tx,
          'SELECT id FROM components WHERE id = ? FOR UPDATE',
          [componentId],
        );

        if (!component) {
          throw new InvitationComponentNotFoundError(componentId);
        }
      }

      if (activityIds.length > 0) {
        await this.executeOn(
          tx,
          `SELECT id FROM activities
           WHERE id IN (${this.placeholders(activityIds)})
           ORDER BY id FOR UPDATE`,
          activityIds,
        );

        if (await this.hasActivityLeader(activityIds, tx)) {
          throw new InvitationActivityAlreadyHasLeaderError(
            activityIds.map((activityId) => ({ activityId })),
          );
        }
      }

      if (
        componentId !== null &&
        (await this.hasComponentLeader(componentId, tx))
      ) {
        throw new InvitationComponentAlreadyHasLeaderError(componentId);
      }

      const [row] = await this.executeOn(
        tx,
        `INSERT INTO invitations
           (email, first_name, last_name, department_id, component_id, title, role_ids, activity_ids)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
        [
          invitation.email,
          invitation.firstName,
          invitation.lastName,
          invitation.departmentId,
          componentId,
          invitation.title,
          JSON.stringify(invitation.roleIds),
          JSON.stringify(activityIds),
        ],
      );

      return row.id;
    });
  }

  async delete(id: string): Promise<void> {
    await this.execute(`DELETE FROM invitations WHERE id = ?`, [id]);
  }

  async findById(id: string): Promise<Invitation | null> {
    return this.searchOne(`SELECT * FROM invitations WHERE id = ?`, [id]);
  }

  async findAll(): Promise<Invitation[]> {
    return this.searchMany(
      `SELECT * FROM invitations ORDER BY created_at DESC`,
    );
  }

  async existsByEmail(email: string): Promise<boolean> {
    const rows = await this.execute(
      `SELECT 1 FROM invitations WHERE email = ? LIMIT 1`,
      [email],
    );
    return rows.length > 0;
  }

  async hasComponentLeader(componentId: number, tx?: Tx): Promise<boolean> {
    const query = (sql: string, params: unknown[]) =>
      tx ? this.executeOn(tx, sql, params) : this.execute(sql, params);

    const invRows = await query(
      'SELECT 1 FROM invitations WHERE component_id = ? LIMIT 1',
      [componentId],
    );
    if (invRows.length > 0) return true;

    const userRows = await query(
      'SELECT 1 FROM users WHERE component_id = ? LIMIT 1',
      [componentId],
    );
    return userRows.length > 0;
  }

  async isSingleHolderRoleTaken(roleCode: string, tx?: Tx): Promise<boolean> {
    const query = (sql: string, params: unknown[]) =>
      tx ? this.executeOn(tx, sql, params) : this.execute(sql, params);

    const userRows = await query(
      `SELECT 1 FROM user_roles ur
       INNER JOIN users u ON u.id = ur.user_id
       INNER JOIN roles r ON r.id = ur.role_id
       WHERE r.code = ? AND u.is_active = TRUE LIMIT 1`,
      [roleCode],
    );
    if (userRows.length > 0) return true;

    const invRows = await query(
      `SELECT 1 FROM invitations i
       INNER JOIN roles r ON r.code = ?
       WHERE JSON_CONTAINS(i.role_ids, CAST(r.id AS CHAR)) LIMIT 1`,
      [roleCode],
    );
    return invRows.length > 0;
  }

  async hasActivityLeader(activityIds: number[], tx?: Tx): Promise<boolean> {
    if (activityIds.length === 0) return false;

    const query = (sql: string, params: unknown[]) =>
      tx ? this.executeOn(tx, sql, params) : this.execute(sql, params);

    const userRows = await query(
      `SELECT 1 FROM user_activities
       WHERE activity_id IN (${this.placeholders(activityIds)}) LIMIT 1`,
      activityIds,
    );
    if (userRows.length > 0) return true;

    for (const id of activityIds) {
      const invRows = await query(
        'SELECT 1 FROM invitations WHERE JSON_CONTAINS(activity_ids, ?) LIMIT 1',
        [JSON.stringify(id)],
      );
      if (invRows.length > 0) return true;
    }

    return false;
  }
  async findByEmail(email: string): Promise<Invitation | null> {
    return this.searchOne(`SELECT * FROM invitations WHERE email = ? LIMIT 1`, [
      email,
    ]);
  }
  protected toDomain(row: any): Invitation {
    return Invitation.rehydrate({
      id: row.id,
      clerkInvitationId: row.clerk_invitation_id,
      email: row.email,
      firstName: row.first_name,
      lastName: row.last_name,
      departmentId: Number(row.department_id),
      componentId: row.component_id ? Number(row.component_id) : null,
      title: row.title,
      roleIds:
        typeof row.role_ids === 'string'
          ? JSON.parse(row.role_ids)
          : row.role_ids,
      activityIds:
        typeof row.activity_ids === 'string'
          ? JSON.parse(row.activity_ids)
          : row.activity_ids,
      createdAt: row.created_at,
    });
  }
}
