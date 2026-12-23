import { Injectable, Logger } from '@nestjs/common';
import { User, UserId } from './user.model';
import type { TransferableRoleCode, EditableRoleCode } from './role-codes';
import {
  ClerkUserRepositoryI,
  UserLogicI,
  UserRepositoryI,
  UserProfileUpdate,
} from './user.ports';
import { InvitationRepositoryI } from './invitation.ports';
import {
  ClerkUserError,
  UserAlreadyExistsError,
  UserNotCreatedError,
  UserNotRegisteredError,
  UserNotFoundError,
} from './user.errors';

@Injectable()
export class UserLogic implements UserLogicI {
  private readonly logger = new Logger(UserLogic.name);
  constructor(
    private readonly userRepository: UserRepositoryI,
    private readonly invitationRepository: InvitationRepositoryI,
    private readonly clerkUserRepository: ClerkUserRepositoryI,
  ) {}

  async createFromInvitation(
    clerkId: string,
    email: string,
  ): Promise<UserId | null> {
    // 1. Buscar la invitación
    const invitation = await this.invitationRepository.findByEmail(email);

    // Si no hay invitación, ignoramos el evento (ej. Super Admin creado desde Clerk)
    if (!invitation) {
      return null;
    }

    // 2. Armar la entidad User con los datos de la invitación
    const user = User.create({
      clerkId: clerkId,
      email: invitation.email,
      firstName: invitation.firstName,
      lastName: invitation.lastName,
      departmentId: invitation.departmentId,
      componentId: invitation.componentId,
      title: invitation.title,
      roleIds: invitation.roleIds,
      activityIds: invitation.activityIds,
    });

    // 3. Guardar en BD y borrar la invitación ya usada, en una sola transacción
    // (UserMariaDBRepository ya hace las validaciones pesadas)
    return this.userRepository.save(user, invitation.id);
  }

  async deactivate(id: UserId): Promise<void> {
    const exists = await this.userRepository.deactivate(id);
    if (!exists) {
      throw new UserNotFoundError();
    }
  }

  async reactivate(id: UserId): Promise<void> {
    const exists = await this.userRepository.reactivate(id);
    if (!exists) {
      throw new UserNotFoundError();
    }
  }
  async transferRole(
    roleCode: TransferableRoleCode,
    currentHolderId: UserId,
    nextHolderId: UserId,
    reactivateNextHolder = false,
  ): Promise<void> {
    const currentId = currentHolderId.toLowerCase();
    const nextId = nextHolderId.toLowerCase();
    await this.userRepository.transferRole(
      roleCode,
      currentId,
      nextId,
      reactivateNextHolder,
    );
    await this.syncClerkMetadata([currentId, nextId]);
  }
  async setActivityLeader(
    activityId: number,
    currentLeaderId: UserId | null,
    nextLeaderId: UserId | null,
  ): Promise<void> {
    const currentId = currentLeaderId?.toLowerCase() ?? null;
    const nextId = nextLeaderId?.toLowerCase() ?? null;
    await this.userRepository.setActivityLeader(activityId, currentId, nextId);
    await this.syncClerkMetadata([currentId, nextId]);
  }
  async setComponentLeader(
    componentId: number,
    currentLeaderId: UserId | null,
    nextLeaderId: UserId | null,
  ): Promise<void> {
    const currentId = currentLeaderId?.toLowerCase() ?? null;
    const nextId = nextLeaderId?.toLowerCase() ?? null;
    await this.userRepository.setComponentLeader(
      componentId,
      currentId,
      nextId,
    );
    await this.syncClerkMetadata([currentId, nextId]);
  }
  async setRoleAssignment(
    id: UserId,
    roleCode: EditableRoleCode,
    assigned: boolean,
  ): Promise<void> {
    const userId = id.toLowerCase();
    const updated = await this.userRepository.setRoleAssignment(
      userId,
      roleCode,
      assigned,
    );

    if (!updated) {
      throw new UserNotFoundError();
    }
    await this.syncClerkMetadata([userId]);
  }
  async getUsers(): Promise<User[]> {
    return await this.userRepository.findAll();
  }
  async getCurrentUser(clerkId: string): Promise<User | null> {
    return this.userRepository.findByClerkId(clerkId);
  }
  async updateProfile(id: UserId, profile: UserProfileUpdate): Promise<void> {
    const updated = await this.userRepository.updateProfile(id, {
      firstName: profile.firstName.trim(),
      lastName: profile.lastName.trim(),
      title: profile.title.trim(),
      departmentId: profile.departmentId,
    });

    if (!updated) {
      throw new UserNotFoundError();
    }
    await this.retryProfileSync(id);
  }

  async retryProfileSync(id: UserId): Promise<boolean> {
    const pending = await this.userRepository.syncPendingProfile(
      id,
      async (clerkId, metadata) => {
        try {
          await this.clerkUserRepository.updateProfileMetadata(
            clerkId,
            metadata,
          );
          return true;
        } catch {
          this.logger.warn(
            `Sincronización de ficha pendiente para el usuario ${id}`,
          );
          return false;
        }
      },
    );

    if (pending === null) {
      throw new UserNotFoundError();
    }

    return pending;
  }

  // Después de un cambio de roles o asignaciones, copia a Clerk la ficha de
  // cada cuenta afectada. Si Clerk falla, la cuenta queda pendiente.
  private async syncClerkMetadata(ids: (UserId | null)[]): Promise<void> {
    for (const id of new Set(ids)) {
      if (id !== null) {
        await this.retryProfileSync(id);
      }
    }
  }

  // Se llama al iniciar sesión: si Clerk registró al usuario pero el webhook
  // no llegó o falló, se crea aquí a partir de su invitación pendiente.
  async syncFromClerk(clerkId: string): Promise<User> {
    const existing = await this.userRepository.findByClerkId(clerkId);
    if (existing) {
      return existing;
    }

    const email = await this.clerkUserRepository.getPrimaryEmail(clerkId);
    if (!email) {
      throw new ClerkUserError('El usuario no tiene un correo principal.');
    }

    try {
      const userId = await this.createFromInvitation(clerkId, email);
      if (!userId) {
        throw new UserNotRegisteredError(email);
      }
    } catch (error) {
      // El webhook pudo haber creado al usuario al mismo tiempo
      if (!(error instanceof UserAlreadyExistsError)) {
        throw error;
      }
    }

    const user = await this.userRepository.findByClerkId(clerkId);
    if (!user) {
      throw new UserNotCreatedError();
    }
    return user;
  }
}
