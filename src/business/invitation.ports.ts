import { Invitation } from './invitation.model';

export abstract class InvitationLogicI {
  abstract send(invitation: Invitation): Promise<void>;
  abstract cancel(invitationId: string): Promise<void>;
  abstract retry(invitationId: string): Promise<void>;
  abstract getInvitations(): Promise<Invitation[]>;
}

// Base de datos
export abstract class InvitationRepositoryI {
  abstract save(invitation: Invitation): Promise<string>; // Retorna el UUID
  abstract delete(id: string): Promise<void>;
  abstract findById(id: string): Promise<Invitation | null>;
  abstract findAll(): Promise<Invitation[]>;
  abstract existsByEmail(email: string): Promise<boolean>;
  abstract hasComponentLeader(componentId: number): Promise<boolean>;
  abstract hasActivityLeader(activityIds: number[]): Promise<boolean>;
  // Ocupado = una cuenta activa lo tiene o una invitación pendiente lo trae.
  abstract isSingleHolderRoleTaken(roleCode: string): Promise<boolean>;
  abstract findByEmail(email: string): Promise<Invitation | null>;
}

// Clerk
export abstract class ClerkInvitationRepositoryI {
  abstract sendClerkInvitation(invitation: Invitation): Promise<string>; // Retorna el clerk_invitation_id
  abstract revokeClerkInvitation(clerkInvitationId: string): Promise<void>;
  abstract findPendingInvitationId(email: string): Promise<string | null>; // null si Clerk no tiene una pendiente
}
