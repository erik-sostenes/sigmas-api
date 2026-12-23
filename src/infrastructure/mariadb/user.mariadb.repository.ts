import { Injectable } from '@nestjs/common';
import { MariaDBRepository, Tx } from './mariadb.repository';
import {
  UserRepositoryI,
  type UserClerkMetadata,
  type UserProfileUpdate,
} from '../../business/user.ports';
import { User, UserId } from '../../business/user.model';
import {
  ROLE,
  type TransferableRoleCode,
  type EditableRoleCode,
} from '../../business/role-codes';
import {
  REVIEW_PENDING_STATUSES,
  SUFFICIENCY_PENDING_STATUSES,
} from '../../business/purchase-request.stages';
import {
  isDuplicateEntry,
  isForeignKeyViolation,
  isSqlError,
  foreignKeyColumn,
} from './mariadb.errors';
import {
  UserAlreadyExistsError,
  UserDepartmentNotFoundError,
  UserComponentNotFoundError,
  UserRolesNotFoundError,
  UserActivitiesNotFoundError,
  InvalidUserActivitiesRoleError,
  InvalidUserComponentRoleError,
  ComponentAlreadyHasLeaderError,
  LeaderUserRequiresActivitiesError,
  ActivityAlreadyHasLeaderError,
  UserNotCreatedError,
  UserRoleAlreadyOccupiedError,
  UserDeactivationBlockedError,
  UserRoleTransferBlockedError,
  UserRoleUpdateBlockedError,
  UserActivityLeadershipBlockedError,
  UserComponentLeadershipBlockedError,
} from '../../business/user.errors';

@Injectable()
export class UserMariaDBRepository
  extends MariaDBRepository<User>
  implements UserRepositoryI
{
  async save(user: User, consumedInvitationId?: string): Promise<UserId> {
    const singleHolderRoles =
      user.isActive && user.roleIds.length > 0
        ? await this.execute(
            `SELECT id, name
               FROM roles
              WHERE code IN (?, ?)
                AND id IN (${this.placeholders(user.roleIds)})
              ORDER BY id`,
            [
              ROLE.SUFICIENCIA_PRESUPUESTAL,
              ROLE.SERVICIOS_ADMINISTRATIVOS,
              ...user.roleIds,
            ],
          )
        : [];

    return this.withTransaction(async (tx) => {
      await this.lockRoleRows(
        tx,
        singleHolderRoles.map((role) => role.id),
      );

      for (const role of singleHolderRoles) {
        const holders = await this.executeOn(
          tx,
          `SELECT 1
             FROM user_roles ur
             INNER JOIN users u ON u.id = ur.user_id
            WHERE ur.role_id = ?
              AND u.is_active = TRUE
              AND u.clerk_id <> ?
            LIMIT 1`,
          [role.id, user.clerkId],
        );

        if (holders.length > 0) {
          throw new UserRoleAlreadyOccupiedError(role.name);
        }
      }

      // 1. Validar Departamento
      const depts = await this.executeOn(
        tx,
        `SELECT id FROM departments WHERE id = ? LIMIT 1`,
        [user.departmentId],
      );
      if (depts.length === 0)
        throw new UserDepartmentNotFoundError(user.departmentId);

      // 2. Validar Componente (si aplica) y buscar si ya tiene líder
      let currentComponentLeaderId: string | null = null;
      if (user.componentId !== null) {
        const comps = await this.executeOn(
          tx,
          `SELECT id FROM components WHERE id = ? LIMIT 1`,
          [user.componentId],
        );
        if (comps.length === 0)
          throw new UserComponentNotFoundError(user.componentId);

        // Bloqueamos el componente para ver si ya tiene un líder
        const compLeader = await this.executeOn(
          tx,
          `SELECT id FROM users WHERE component_id = ? FOR UPDATE`,
          [user.componentId],
        );
        if (compLeader.length > 0) {
          currentComponentLeaderId = compLeader[0].id;
        }
      }

      // 3. Validar Roles
      let roleRows: any[] = [];
      if (user.roleIds.length > 0) {
        const rolePlaceholders = this.placeholders(user.roleIds);
        roleRows = await this.executeOn(
          tx,
          `SELECT id, code, requires_activities, requires_component FROM roles WHERE id IN (${rolePlaceholders})`,
          user.roleIds,
        );
        if (roleRows.length !== user.roleIds.length) {
          const foundIds = new Set(roleRows.map((r) => Number(r.id)));
          const missing = user.roleIds.filter((id) => !foundIds.has(id));
          throw new UserRolesNotFoundError(missing.map(String));
        }
      }

      // 4. Validar Reglas de Negocio (Componente vs Roles)
      const requiresComponent = roleRows.some((r) =>
        Boolean(r.requires_component),
      );
      const hasComponent = user.componentId !== null;

      if (requiresComponent !== hasComponent) {
        throw new InvalidUserComponentRoleError();
      }

      // 5. Validar Reglas de Negocio (Actividades vs Roles)
      const requiresActivities = roleRows.some((r) =>
        Boolean(r.requires_activities),
      );
      const hasActivities = user.activityIds.length > 0;

      if (requiresActivities && !hasActivities)
        throw new LeaderUserRequiresActivitiesError();
      if (!requiresActivities && hasActivities)
        throw new InvalidUserActivitiesRoleError();

      // 6. Validar Actividades y Bloquear Filas (FOR UPDATE)
      let lockedActivities: any[] = [];
      if (hasActivities) {
        const actPlaceholders = this.placeholders(user.activityIds);
        lockedActivities = await this.executeOn(
          tx,
          `SELECT a.id, ua.user_id AS leader_id 
           FROM activities a 
           LEFT JOIN user_activities ua ON ua.activity_id = a.id 
           WHERE a.id IN (${actPlaceholders}) FOR UPDATE`,
          user.activityIds,
        );

        if (lockedActivities.length !== user.activityIds.length) {
          const foundIds = new Set(lockedActivities.map((a) => Number(a.id)));
          const missing = user.activityIds.filter((id) => !foundIds.has(id));
          throw new UserActivitiesNotFoundError(missing.map(String));
        }
      }

      // 7. Insertar / Actualizar Usuario
      const existingUsers = await this.executeOn(
        tx,
        `SELECT id FROM users WHERE clerk_id = ? FOR UPDATE`,
        [user.clerkId],
      );

      let userId: string;

      if (existingUsers.length > 0) {
        userId = existingUsers[0].id;
        await this.executeOn(
          tx,
          `UPDATE users SET department_id=?, component_id=?, title=?, first_name=?, last_name=?, email=?, updated_at=CURRENT_TIMESTAMP WHERE id=?`,
          [
            user.departmentId,
            user.componentId,
            user.title,
            user.firstName,
            user.lastName,
            user.email,
            userId,
          ],
        );
      } else {
        const insertResult = await this.executeOn(
          tx,
          `INSERT INTO users (clerk_id, department_id, component_id, title, first_name, last_name, email, is_active) 
           VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
          [
            user.clerkId,
            user.departmentId,
            user.componentId,
            user.title,
            user.firstName,
            user.lastName,
            user.email,
            user.isActive,
          ],
        );
        userId = insertResult[0]?.id;
        if (!userId) throw new UserNotCreatedError();
      }

      // 8. Validar que el Componente no tenga otro líder
      if (
        currentComponentLeaderId !== null &&
        currentComponentLeaderId !== userId
      ) {
        throw new ComponentAlreadyHasLeaderError(
          user.componentId as number,
          currentComponentLeaderId,
        );
      }

      // 9. Validar que las actividades no tengan otro líder (conflicto)
      const conflicts = lockedActivities.filter(
        (a) => a.leader_id !== null && a.leader_id !== userId,
      );
      if (conflicts.length > 0) {
        throw new ActivityAlreadyHasLeaderError(
          conflicts.map((c) => ({
            activityId: Number(c.id),
            currentLeaderId: c.leader_id,
            currentLeaderEmail: null,
          })),
        );
      }

      // 10. Insertar Roles y Actividades
      for (const role of roleRows) {
        await this.executeOn(
          tx,
          `INSERT IGNORE INTO user_roles (user_id, role_id) VALUES (?, ?)`,
          [userId, role.id],
        );
      }
      // Las que ya lidera este usuario (re-sincronización) no se vuelven a insertar
      const newActivities = lockedActivities.filter(
        (a) => a.leader_id !== userId,
      );
      for (const act of newActivities) {
        await this.executeOn(
          tx,
          `INSERT INTO user_activities (user_id, activity_id) VALUES (?, ?)`,
          [userId, act.id],
        );
      }

      // Si se borrara aparte y fallara, la invitación seguiría pendiente y
      // apartaría el puesto de titular único de quien ya se registró.
      if (consumedInvitationId) {
        await this.executeOn(tx, `DELETE FROM invitations WHERE id = ?`, [
          consumedInvitationId,
        ]);
      }

      return userId;
    }).catch((error) => {
      // Los errores de dominio pasan tal cual; solo se traducen los de MariaDB
      if (!isSqlError(error)) throw error;

      if (isDuplicateEntry(error)) throw new UserAlreadyExistsError(user.email);

      if (isForeignKeyViolation(error)) {
        const col = foreignKeyColumn(error);
        if (col === 'department_id')
          throw new UserDepartmentNotFoundError(user.departmentId);
        if (col === 'component_id')
          throw new UserComponentNotFoundError(user.componentId as number);
      }

      throw new UserNotCreatedError();
    });
  }

  private async lockRoleRows(
    tx: Tx,
    roleIds: readonly number[],
  ): Promise<void> {
    for (const roleId of roleIds) {
      await this.executeOn(tx, `SELECT id FROM roles WHERE id = ? FOR UPDATE`, [
        roleId,
      ]);
    }
  }
  // Si un relevo deja a la persona sin roles, su cuenta se desactiva.
  private async deactivateIfWithoutRoles(
    tx: Tx,
    userId: UserId,
  ): Promise<void> {
    await this.executeOn(
      tx,
      `UPDATE users SET is_active = FALSE, updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
          AND NOT EXISTS (SELECT 1 FROM user_roles WHERE user_id = ?)`,
      [userId, userId],
    );
  }
  // Las cuentas cuyos roles o asignaciones cambiaron quedan por copiar a Clerk.
  private async markProfileSyncPending(
    tx: Tx,
    userIds: UserId[],
  ): Promise<void> {
    await this.executeOn(
      tx,
      `UPDATE users
          SET profile_sync_pending = TRUE, updated_at = CURRENT_TIMESTAMP
        WHERE id IN (${this.placeholders(userIds)})`,
      userIds,
    );
  }
  private async hasOtherActiveRoleHolder(
    tx: Tx,
    roleId: number,
    excludedUserId: UserId,
  ): Promise<boolean> {
    const [otherActive] = await this.executeOn(
      tx,
      `SELECT 1
       FROM user_roles ur
       JOIN users u ON u.id = ur.user_id
      WHERE ur.role_id = ? AND u.id <> ? AND u.is_active = TRUE
      LIMIT 1`,
      [roleId, excludedUserId],
    );

    return Boolean(otherActive);
  }
  async reactivate(id: UserId): Promise<boolean> {
    const singleHolderCodes = [
      ROLE.SUFICIENCIA_PRESUPUESTAL,
      ROLE.SERVICIOS_ADMINISTRATIVOS,
    ];
    const roles = await this.execute(
      'SELECT id FROM roles WHERE code IN (?, ?) ORDER BY id',
      singleHolderCodes,
    );

    return this.withTransaction(async (tx) => {
      await this.lockRoleRows(
        tx,
        roles.map((role) => role.id),
      );

      const [user] = await this.executeOn(
        tx,
        'SELECT is_active FROM users WHERE id = ? FOR UPDATE',
        [id],
      );
      if (!user) return false;
      if (user.is_active) return true;

      const [occupiedRole] = await this.executeOn(
        tx,
        `SELECT r.name
           FROM user_roles assigned
           JOIN roles r ON r.id = assigned.role_id
           JOIN user_roles holder ON holder.role_id = r.id
           JOIN users u ON u.id = holder.user_id
          WHERE assigned.user_id = ?
            AND r.code IN (?, ?)
            AND u.id <> assigned.user_id
            AND u.is_active = TRUE
          ORDER BY r.id
          LIMIT 1`,
        [id, ...singleHolderCodes],
      );
      if (occupiedRole) {
        throw new UserRoleAlreadyOccupiedError(occupiedRole.name);
      }

      await this.executeOn(
        tx,
        'UPDATE users SET is_active = TRUE, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
        [id],
      );
      return true;
    });
  }
  private async hasPendingActivityReviews(
    tx: Tx,
    userId: UserId,
    activityId?: number,
  ): Promise<boolean> {
    const activityFilter =
      activityId === undefined ? '' : 'AND rc.activity_id = ?';
    const params = activityId === undefined ? [userId] : [userId, activityId];

    const [pendingReview] = await this.executeOn(
      tx,
      `SELECT 1
         FROM request_components rc
         JOIN purchase_requests pr ON pr.id = rc.purchase_request_id
        WHERE rc.leader_id = ?
          AND rc.leader_status = 'PENDIENTE'
          AND pr.status = 'SOLICITADO'
          ${activityFilter}
        LIMIT 1`,
      params,
    );

    return Boolean(pendingReview);
  }
  private async reassignPendingActivityReviews(
    tx: Tx,
    activityId: number,
    currentLeaderId: UserId,
    nextLeaderId: UserId,
  ): Promise<void> {
    await this.executeOn(
      tx,
      `UPDATE request_components rc
         INNER JOIN purchase_requests pr ON pr.id = rc.purchase_request_id
          SET rc.leader_id = ?
        WHERE rc.activity_id = ?
          AND rc.leader_id = ?
          AND rc.leader_status = 'PENDIENTE'
          AND pr.status = 'SOLICITADO'`,
      [nextLeaderId, activityId, currentLeaderId],
    );
  }

  async deactivate(id: UserId): Promise<boolean> {
    const resourcesCode = ROLE.RECURSOS_MATERIALES;
    const [resourcesRole] = await this.execute(
      'SELECT id FROM roles WHERE code = ?',
      [resourcesCode],
    );

    return this.withTransaction(async (tx) => {
      if (resourcesRole) {
        await this.lockRoleRows(tx, [resourcesRole.id]);
      }

      const [user] = await this.executeOn(
        tx,
        'SELECT is_active, component_id FROM users WHERE id = ? FOR UPDATE',
        [id],
      );
      if (!user) return false;
      if (!user.is_active) return true;

      const [ledActivity] = await this.executeOn(
        tx,
        'SELECT 1 FROM user_activities WHERE user_id = ? LIMIT 1',
        [id],
      );
      if (ledActivity || user.component_id !== null) {
        throw new UserDeactivationBlockedError(
          'Primero releva su liderazgo de actividades o componente.',
        );
      }

      const roles = await this.executeOn(
        tx,
        `SELECT r.code, r.name
           FROM user_roles ur
           JOIN roles r ON r.id = ur.role_id
          WHERE ur.user_id = ?`,
        [id],
      );
      const singleHolderRole = roles.find(
        (role) =>
          role.code === ROLE.SUFICIENCIA_PRESUPUESTAL ||
          role.code === ROLE.SERVICIOS_ADMINISTRATIVOS,
      );
      if (singleHolderRole) {
        throw new UserDeactivationBlockedError(
          `El puesto «${singleHolderRole.name}» requiere un relevo.`,
        );
      }

      if (await this.hasPendingActivityReviews(tx, id)) {
        throw new UserDeactivationBlockedError(
          'La cuenta tiene revisiones pendientes asignadas.',
        );
      }

      if (resourcesRole && roles.some((role) => role.code === resourcesCode)) {
        if (!(await this.hasOtherActiveRoleHolder(tx, resourcesRole.id, id))) {
          throw new UserDeactivationBlockedError(
            'Recursos Materiales y Servicios debe conservar al menos una cuenta activa.',
          );
        }
      }

      await this.executeOn(
        tx,
        'UPDATE users SET is_active = FALSE, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
        [id],
      );
      return true;
    });
  }
  async setRoleAssignment(
    id: UserId,
    roleCode: EditableRoleCode,
    assigned: boolean,
  ): Promise<boolean> {
    const [role] = await this.execute('SELECT id FROM roles WHERE code = ?', [
      roleCode,
    ]);
    if (!role) {
      throw new UserRoleUpdateBlockedError('El rol no está configurado.');
    }

    return this.withTransaction(async (tx) => {
      if (roleCode === ROLE.RECURSOS_MATERIALES) {
        await this.lockRoleRows(tx, [role.id]);
      }

      const [user] = await this.executeOn(
        tx,
        'SELECT is_active FROM users WHERE id = ? FOR UPDATE',
        [id],
      );
      if (!user) return false;

      if (!user.is_active) {
        throw new UserRoleUpdateBlockedError('La cuenta debe estar activa.');
      }

      const assignments = await this.executeOn(
        tx,
        'SELECT role_id FROM user_roles WHERE user_id = ?',
        [id],
      );
      const hasRole = assignments.some(
        (assignment) => Number(assignment.role_id) === Number(role.id),
      );

      if (hasRole === assigned) return true;

      if (assigned) {
        await this.executeOn(
          tx,
          'INSERT INTO user_roles (user_id, role_id) VALUES (?, ?)',
          [id, role.id],
        );
      } else {
        if (assignments.length === 1) {
          throw new UserRoleUpdateBlockedError(
            'La cuenta debe conservar al menos un rol.',
          );
        }

        if (
          roleCode === ROLE.RECURSOS_MATERIALES &&
          !(await this.hasOtherActiveRoleHolder(tx, role.id, id))
        ) {
          throw new UserRoleUpdateBlockedError(
            'Recursos Materiales y Servicios debe conservar al menos una cuenta activa.',
          );
        }

        await this.executeOn(
          tx,
          'DELETE FROM user_roles WHERE user_id = ? AND role_id = ?',
          [id, role.id],
        );
      }

      await this.markProfileSyncPending(tx, [id]);

      return true;
    });
  }
  async setActivityLeader(
    activityId: number,
    currentLeaderId: UserId | null,
    nextLeaderId: UserId | null,
  ): Promise<void> {
    await this.withTransaction(async (tx) => {
      const [activity] = await this.executeOn(
        tx,
        'SELECT id FROM activities WHERE id = ? FOR UPDATE',
        [activityId],
      );
      if (!activity) {
        throw new UserActivitiesNotFoundError([String(activityId)]);
      }

      const [assignment] = await this.executeOn(
        tx,
        'SELECT user_id FROM user_activities WHERE activity_id = ? FOR UPDATE',
        [activityId],
      );
      if ((assignment?.user_id ?? null) !== currentLeaderId) {
        throw new UserActivityLeadershipBlockedError(
          'La asignación cambió. Actualiza la lista e inténtalo de nuevo.',
        );
      }
      if (currentLeaderId === nextLeaderId) return;

      const userIds = [currentLeaderId, nextLeaderId].filter(
        (id) => id !== null,
      );
      const userPlaceholders = this.placeholders(userIds);
      const users = await this.executeOn(
        tx,
        `SELECT id, is_active FROM users
         WHERE id IN (${userPlaceholders}) ORDER BY id FOR UPDATE`,
        userIds,
      );

      const [role] = await this.executeOn(
        tx,
        'SELECT id FROM roles WHERE code = ?',
        [ROLE.LIDER_ACTIVIDAD],
      );
      if (!role) {
        throw new UserActivityLeadershipBlockedError(
          'El rol de Líder de actividad no está configurado.',
        );
      }

      if (nextLeaderId !== null) {
        const nextLeader = users.find((user) => user.id === nextLeaderId);
        const [nextLeaderRole] = await this.executeOn(
          tx,
          'SELECT 1 FROM user_roles WHERE user_id = ? AND role_id = ?',
          [nextLeaderId, role.id],
        );
        if (!nextLeader?.is_active || !nextLeaderRole) {
          throw new UserActivityLeadershipBlockedError(
            'Elige una cuenta activa con el rol Líder de actividad.',
          );
        }
      }

      if (currentLeaderId === null) {
        const [reservation] = await this.executeOn(
          tx,
          'SELECT 1 FROM invitations WHERE JSON_CONTAINS(activity_ids, ?) LIMIT 1',
          [JSON.stringify(activityId)],
        );
        if (reservation) {
          throw new UserActivityLeadershipBlockedError(
            'La actividad está reservada por una invitación pendiente.',
          );
        }
      } else {
        if (
          nextLeaderId === null &&
          (await this.hasPendingActivityReviews(
            tx,
            currentLeaderId,
            activityId,
          ))
        ) {
          throw new UserActivityLeadershipBlockedError(
            'La actividad tiene revisiones pendientes. Cambia de líder para reasignarlas.',
          );
        }

        const [remainingActivity] = await this.executeOn(
          tx,
          'SELECT 1 FROM user_activities WHERE user_id = ? AND activity_id <> ? LIMIT 1',
          [currentLeaderId, activityId],
        );
        if (!remainingActivity) {
          await this.executeOn(
            tx,
            'DELETE FROM user_roles WHERE user_id = ? AND role_id = ?',
            [currentLeaderId, role.id],
          );
          await this.deactivateIfWithoutRoles(tx, currentLeaderId);
        }

        if (nextLeaderId !== null) {
          await this.reassignPendingActivityReviews(
            tx,
            activityId,
            currentLeaderId,
            nextLeaderId,
          );
        }

        await this.executeOn(
          tx,
          'DELETE FROM user_activities WHERE activity_id = ?',
          [activityId],
        );
      }

      if (nextLeaderId !== null) {
        await this.executeOn(
          tx,
          'INSERT INTO user_activities (user_id, activity_id) VALUES (?, ?)',
          [nextLeaderId, activityId],
        );
      }

      await this.markProfileSyncPending(tx, userIds);
    });
  }
  async setComponentLeader(
    componentId: number,
    currentLeaderId: UserId | null,
    nextLeaderId: UserId | null,
  ): Promise<void> {
    await this.withTransaction(async (tx) => {
      const [component] = await this.executeOn(
        tx,
        'SELECT id FROM components WHERE id = ? FOR UPDATE',
        [componentId],
      );
      if (!component) {
        throw new UserComponentNotFoundError(componentId);
      }

      const userIds = [
        ...new Set([currentLeaderId, nextLeaderId].filter((id) => id !== null)),
      ];
      const users =
        userIds.length > 0
          ? await this.executeOn(
              tx,
              `SELECT id, is_active, component_id FROM users
           WHERE id IN (${this.placeholders(userIds)}) ORDER BY id FOR UPDATE`,
              userIds,
            )
          : [];

      const [holder] = await this.executeOn(
        tx,
        'SELECT id FROM users WHERE component_id = ? LIMIT 1',
        [componentId],
      );
      if ((holder?.id ?? null) !== currentLeaderId) {
        throw new UserComponentLeadershipBlockedError(
          'La asignación cambió. Actualiza la lista e inténtalo de nuevo.',
        );
      }
      if (currentLeaderId === nextLeaderId) return;

      if (nextLeaderId !== null) {
        const [reservation] = await this.executeOn(
          tx,
          'SELECT 1 FROM invitations WHERE component_id = ? LIMIT 1',
          [componentId],
        );
        if (reservation) {
          throw new UserComponentLeadershipBlockedError(
            'El componente está reservado por una invitación pendiente.',
          );
        }

        const nextLeader = users.find((user) => user.id === nextLeaderId);
        if (!nextLeader?.is_active || nextLeader.component_id !== null) {
          throw new UserComponentLeadershipBlockedError(
            'Elige una cuenta activa que todavía no tenga un componente.',
          );
        }
      }

      const [role] = await this.executeOn(
        tx,
        'SELECT id FROM roles WHERE code = ?',
        [ROLE.LIDER_COMPONENTE],
      );
      if (!role) {
        throw new UserComponentLeadershipBlockedError(
          'El rol de Líder de componente no está configurado.',
        );
      }

      if (currentLeaderId !== null) {
        await this.executeOn(
          tx,
          'UPDATE users SET component_id = NULL WHERE id = ?',
          [currentLeaderId],
        );
        await this.executeOn(
          tx,
          'DELETE FROM user_roles WHERE user_id = ? AND role_id = ?',
          [currentLeaderId, role.id],
        );
        await this.deactivateIfWithoutRoles(tx, currentLeaderId);
      }

      if (nextLeaderId !== null) {
        await this.executeOn(
          tx,
          'UPDATE users SET component_id = ? WHERE id = ?',
          [componentId, nextLeaderId],
        );
        await this.executeOn(
          tx,
          `INSERT INTO user_roles (user_id, role_id) VALUES (?, ?)
           ON DUPLICATE KEY UPDATE role_id = VALUES(role_id)`,
          [nextLeaderId, role.id],
        );
      }

      await this.markProfileSyncPending(tx, userIds);
    });
  }
  async transferRole(
    roleCode: TransferableRoleCode,
    currentHolderId: UserId,
    nextHolderId: UserId,
    reactivateNextHolder = false,
  ): Promise<void> {
    if (currentHolderId === nextHolderId) {
      throw new UserRoleTransferBlockedError(
        'Elige una cuenta distinta del titular actual.',
      );
    }

    const roles = await this.execute(
      'SELECT id, code FROM roles WHERE code IN (?, ?) ORDER BY id',
      [ROLE.SUFICIENCIA_PRESUPUESTAL, ROLE.SERVICIOS_ADMINISTRATIVOS],
    );
    const role = roles.find((candidate) => candidate.code === roleCode);
    if (!role) {
      throw new UserRoleTransferBlockedError('El puesto no está configurado.');
    }

    await this.withTransaction(async (tx) => {
      const roleIdsToLock = reactivateNextHolder
        ? roles.map((candidate) => candidate.id)
        : [role.id];
      await this.lockRoleRows(tx, roleIdsToLock);

      const accounts = await this.executeOn(
        tx,
        'SELECT id, is_active FROM users WHERE id IN (?, ?) ORDER BY id FOR UPDATE',
        [currentHolderId, nextHolderId],
      );
      const nextHolder = accounts.find(
        (account) => account.id === nextHolderId,
      );
      if (!nextHolder || (!reactivateNextHolder && !nextHolder.is_active)) {
        throw new UserRoleTransferBlockedError(
          'La cuenta que recibe el puesto debe estar activa.',
        );
      }

      if (reactivateNextHolder && nextHolder.is_active) {
        throw new UserRoleTransferBlockedError(
          'La cuenta ya está activa. Actualiza la lista de usuarios.',
        );
      }

      const holders = await this.executeOn(
        tx,
        `SELECT u.id
           FROM user_roles ur
           JOIN users u ON u.id = ur.user_id
          WHERE ur.role_id = ? AND u.is_active = TRUE`,
        [role.id],
      );
      if (holders.length !== 1 || holders[0].id !== currentHolderId) {
        throw new UserRoleTransferBlockedError(
          'Verifica quién ocupa actualmente el puesto.',
        );
      }
      if (reactivateNextHolder) {
        const [assignment] = await this.executeOn(
          tx,
          'SELECT 1 FROM user_roles WHERE user_id = ? AND role_id = ?',
          [nextHolderId, role.id],
        );
        if (!assignment) {
          throw new UserRoleTransferBlockedError(
            'La cuenta inactiva debe tener asignado el puesto del relevo.',
          );
        }

        const [occupiedRole] = await this.executeOn(
          tx,
          `SELECT r.name
       FROM user_roles assigned
       JOIN roles r ON r.id = assigned.role_id
       JOIN user_roles holder ON holder.role_id = r.id
       JOIN users u ON u.id = holder.user_id
      WHERE assigned.user_id = ?
        AND r.code IN (?, ?)
        AND r.id <> ?
        AND u.is_active = TRUE
      LIMIT 1`,
          [
            nextHolderId,
            ROLE.SUFICIENCIA_PRESUPUESTAL,
            ROLE.SERVICIOS_ADMINISTRATIVOS,
            role.id,
          ],
        );
        if (occupiedRole) {
          throw new UserRoleAlreadyOccupiedError(occupiedRole.name);
        }
      }
      const pendingStatuses =
        roleCode === ROLE.SUFICIENCIA_PRESUPUESTAL
          ? SUFFICIENCY_PENDING_STATUSES
          : REVIEW_PENDING_STATUSES;
      const [pendingRequest] = await this.executeOn(
        tx,
        `SELECT id FROM purchase_requests
          WHERE status IN (${this.placeholders([...pendingStatuses])})
          LIMIT 1`,
        [...pendingStatuses],
      );
      if (pendingRequest) {
        throw new UserRoleTransferBlockedError(
          'El titular tiene solicitudes pendientes de revisión.',
        );
      }
      if (reactivateNextHolder) {
        await this.executeOn(
          tx,
          'DELETE FROM user_roles WHERE user_id = ? AND role_id = ?',
          [currentHolderId, role.id],
        );
        await this.executeOn(
          tx,
          'UPDATE users SET is_active = TRUE, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
          [nextHolderId],
        );
      } else {
        await this.executeOn(
          tx,
          'UPDATE user_roles SET user_id = ? WHERE user_id = ? AND role_id = ?',
          [nextHolderId, currentHolderId, role.id],
        );
      }
      await this.deactivateIfWithoutRoles(tx, currentHolderId);
      await this.markProfileSyncPending(tx, [currentHolderId, nextHolderId]);
    });
  }
  async hasActiveRole(clerkId: string, roleCode: string): Promise<boolean> {
    const rows = await this.execute(
      `SELECT 1 FROM users u 
       INNER JOIN user_roles ur ON ur.user_id = u.id 
       INNER JOIN roles r ON r.id = ur.role_id 
       WHERE u.clerk_id = ? AND u.is_active = TRUE AND r.code = ? LIMIT 1`,
      [clerkId, roleCode],
    );
    return rows.length > 0;
  }
  async existsByEmail(email: string): Promise<boolean> {
    const rows = await this.execute(
      `SELECT 1 FROM users WHERE email = ? LIMIT 1`,
      [email],
    );
    return rows.length > 0;
  }

  async updateProfile(
    id: UserId,
    profile: UserProfileUpdate,
  ): Promise<boolean> {
    return this.withTransaction(async (tx) => {
      const users = await this.executeOn(
        tx,
        `SELECT id FROM users WHERE id = ? FOR UPDATE`,
        [id],
      );

      if (users.length === 0) return false;

      try {
        await this.executeOn(
          tx,
          `UPDATE users
           SET first_name = ?, last_name = ?, title = ?, department_id = ?,
               profile_sync_pending = TRUE,
               updated_at = CURRENT_TIMESTAMP
           WHERE id = ?`,
          [
            profile.firstName,
            profile.lastName,
            profile.title,
            profile.departmentId,
            id,
          ],
        );
      } catch (error) {
        if (
          isForeignKeyViolation(error) &&
          foreignKeyColumn(error) === 'department_id'
        ) {
          throw new UserDepartmentNotFoundError(profile.departmentId);
        }
        throw error;
      }

      return true;
    });
  }
  async syncPendingProfile(
    id: UserId,
    sync: (clerkId: string, metadata: UserClerkMetadata) => Promise<boolean>,
  ): Promise<boolean | null> {
    return this.withTransaction(async (tx) => {
      const [user] = await this.executeOn(
        tx,
        `SELECT u.clerk_id, u.first_name, u.last_name, u.title, u.department_id,
                u.component_id, u.profile_sync_pending,
                (SELECT JSON_ARRAYAGG(ur.role_id) FROM user_roles ur WHERE ur.user_id = u.id) AS role_ids,
                (SELECT JSON_ARRAYAGG(ua.activity_id) FROM user_activities ua WHERE ua.user_id = u.id) AS activity_ids
         FROM users u
         WHERE u.id = ?
         FOR UPDATE`,
        [id],
      );

      if (!user) return null;
      if (!user.profile_sync_pending) return false;

      const synced = await sync(user.clerk_id, {
        firstName: user.first_name,
        lastName: user.last_name,
        title: user.title,
        departmentId: user.department_id,
        roleIds: this.parseIds(user.role_ids),
        activityIds: this.parseIds(user.activity_ids),
        componentId: user.component_id ? Number(user.component_id) : null,
      });

      if (!synced) return true;

      await this.executeOn(
        tx,
        `UPDATE users SET profile_sync_pending = FALSE WHERE id = ?`,
        [id],
      );

      return false;
    });
  }
  async findAll(): Promise<User[]> {
    return this.searchMany(
      `SELECT u.*,
         (SELECT JSON_ARRAYAGG(ur.role_id) FROM user_roles ur WHERE ur.user_id = u.id) AS role_ids,
         (SELECT JSON_ARRAYAGG(ua.activity_id) FROM user_activities ua WHERE ua.user_id = u.id) AS activity_ids
       FROM users u
       ORDER BY u.created_at DESC`,
    );
  }

  async findByClerkId(clerkId: string): Promise<User | null> {
    return this.searchOne(
      `SELECT u.*,
         (SELECT JSON_ARRAYAGG(ur.role_id) FROM user_roles ur WHERE ur.user_id = u.id) AS role_ids,
         (SELECT JSON_ARRAYAGG(ua.activity_id) FROM user_activities ua WHERE ua.user_id = u.id) AS activity_ids
       FROM users u
       WHERE u.clerk_id = ?
       LIMIT 1`,
      [clerkId],
    );
  }

  private parseIds(value: unknown): number[] {
    if (value === null || value === undefined) return [];
    const ids = typeof value === 'string' ? JSON.parse(value) : value;
    return Array.isArray(ids) ? ids.map(Number) : [];
  }

  protected toDomain(row: any): User {
    return User.rehydrate({
      id: row.id,
      clerkId: row.clerk_id,
      departmentId: Number(row.department_id),
      componentId: row.component_id ? Number(row.component_id) : null,
      title: row.title,
      firstName: row.first_name,
      lastName: row.last_name,
      email: row.email,
      isActive: Boolean(row.is_active),
      profileSyncPending: Boolean(row.profile_sync_pending),
      roleIds: this.parseIds(row.role_ids),
      activityIds: this.parseIds(row.activity_ids),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    });
  }
}
