import { Injectable } from '@nestjs/common';
import { createClerkClient } from '@clerk/backend';
import { Invitation } from '../../business/invitation.model';
import {
  ClerkInvitationError,
  InvitationAlreadyAcceptedError,
} from '../../business/invitation.errors';
import { ClerkInvitationRepositoryI } from '../../business/invitation.ports';

const DEFAULT_FRONTEND_ORIGIN = 'http://localhost:5173';
const INVITATION_REDIRECT_PATH = '/user-register';

// Clerk manda el detalle en errors[0].message; si no viene, se usa el mensaje general.
function toClerkInvitationError(error: any): ClerkInvitationError {
  return new ClerkInvitationError(error.errors?.[0]?.message || error.message);
}

@Injectable()
export class ClerkInvitationRepository implements ClerkInvitationRepositoryI {
  private readonly clerkClient = createClerkClient({
    secretKey: process.env.CLERK_SECRET_KEY,
  });

  async sendClerkInvitation(invitation: Invitation): Promise<string> {
    // El primer origen de ORIGINS es el frontend al que vuelve el invitado.
    const frontendOrigin =
      process.env.ORIGINS?.split(',')[0]?.trim().replace(/\/+$/, '') ||
      DEFAULT_FRONTEND_ORIGIN;

    const redirectUrl = `${frontendOrigin}${INVITATION_REDIRECT_PATH}`;
    const publicMetadata = {
      firstName: invitation.firstName,
      lastName: invitation.lastName,
      departmentId: invitation.departmentId,
      title: invitation.title,
      roleIds: invitation.roleIds,
      activityIds: invitation.activityIds,
      ...(invitation.componentId && { componentId: invitation.componentId }),
    };

    try {
      const response = await this.clerkClient.invitations.createInvitation({
        emailAddress: invitation.email,
        publicMetadata,
        redirectUrl,
      });

      return response.id;
    } catch (error: any) {
      throw toClerkInvitationError(error);
    }
  }

  async revokeClerkInvitation(clerkInvitationId: string): Promise<void> {
    try {
      await this.clerkClient.invitations.revokeInvitation(clerkInvitationId);
    } catch (error: any) {
      if (error.errors?.[0]?.code === 'invitation_already_accepted') {
        throw new InvitationAlreadyAcceptedError();
      }
      throw toClerkInvitationError(error);
    }
  }

  async findPendingInvitationId(email: string): Promise<string | null> {
    try {
      // `query` también busca por coincidencia parcial: se confirma el correo exacto.
      const { data } = await this.clerkClient.invitations.getInvitationList({
        query: email,
        status: 'pending',
      });
      const pending = data.find(
        (clerkInvitation) =>
          clerkInvitation.emailAddress.toLowerCase() === email.toLowerCase(),
      );
      return pending?.id ?? null;
    } catch (error: any) {
      throw toClerkInvitationError(error);
    }
  }
}
