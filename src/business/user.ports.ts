import { TransferableRoleCode, type EditableRoleCode } from './role-codes';
import { User, UserId } from './user.model';

export type UserProfileUpdate = {
  firstName: string;
  lastName: string;
  title: string;
  departmentId: number;
};

// Lo que se copia al publicMetadata de Clerk: la ficha más sus asignaciones.
export type UserClerkMetadata = UserProfileUpdate & {
  roleIds: number[];
  activityIds: number[];
  componentId: number | null;
};

// Left port
export abstract class UserLogicI {
  abstract createFromInvitation(
    clerkId: string,
    email: string,
  ): Promise<UserId | null>;
  abstract getUsers(): Promise<User[]>;
  abstract getCurrentUser(clerkId: string): Promise<User | null>;
  abstract reactivate(id: UserId): Promise<void>;
  abstract transferRole(
    roleCode: TransferableRoleCode,
    currentHolderId: UserId,
    nextHolderId: UserId,
    reactivateNextHolder?: boolean,
  ): Promise<void>;
  abstract deactivate(id: UserId): Promise<void>;
  abstract setActivityLeader(
    activityId: number,
    currentLeaderId: UserId | null,
    nextLeaderId: UserId | null,
  ): Promise<void>;
  abstract setComponentLeader(
    componentId: number,
    currentLeaderId: UserId | null,
    nextLeaderId: UserId | null,
  ): Promise<void>;
  abstract setRoleAssignment(
    id: UserId,
    roleCode: EditableRoleCode,
    assigned: boolean,
  ): Promise<void>;
  abstract updateProfile(id: UserId, profile: UserProfileUpdate): Promise<void>;
  abstract retryProfileSync(id: UserId): Promise<boolean>;
  abstract syncFromClerk(clerkId: string): Promise<User>;
}

// Right port
export abstract class UserRepositoryI {
  // Con consumedInvitationId, la invitación se borra en la misma transacción.
  abstract save(user: User, consumedInvitationId?: string): Promise<UserId>;
  abstract reactivate(id: UserId): Promise<boolean>;
  abstract deactivate(id: UserId): Promise<boolean>;
  abstract transferRole(
    roleCode: TransferableRoleCode,
    currentHolderId: UserId,
    nextHolderId: UserId,
    reactivateNextHolder?: boolean,
  ): Promise<void>;
  abstract setActivityLeader(
    activityId: number,
    currentLeaderId: UserId | null,
    nextLeaderId: UserId | null,
  ): Promise<void>;
  abstract setComponentLeader(
    componentId: number,
    currentLeaderId: UserId | null,
    nextLeaderId: UserId | null,
  ): Promise<void>;
  abstract setRoleAssignment(
    id: UserId,
    roleCode: EditableRoleCode,
    assigned: boolean,
  ): Promise<boolean>;
  abstract updateProfile(
    id: UserId,
    profile: UserProfileUpdate,
  ): Promise<boolean>;
  abstract syncPendingProfile(
    id: UserId,
    sync: (clerkId: string, metadata: UserClerkMetadata) => Promise<boolean>,
  ): Promise<boolean | null>;
  abstract hasActiveRole(clerkId: string, roleCode: string): Promise<boolean>;
  abstract existsByEmail(email: string): Promise<boolean>;
  abstract findAll(): Promise<User[]>;
  abstract findByClerkId(clerkId: string): Promise<User | null>;
}

// Clerk
export abstract class ClerkUserRepositoryI {
  abstract getPrimaryEmail(clerkId: string): Promise<string | null>;
  abstract updateProfileMetadata(
    clerkId: string,
    metadata: UserClerkMetadata,
  ): Promise<void>;
}
