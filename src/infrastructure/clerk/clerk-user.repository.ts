import { Injectable } from '@nestjs/common';
import { createClerkClient } from '@clerk/backend';
import { ClerkUserError } from '../../business/user.errors';
import {
  ClerkUserRepositoryI,
  type UserProfileUpdate,
} from '../../business/user.ports';

@Injectable()
export class ClerkUserRepository implements ClerkUserRepositoryI {
  private readonly clerkClient = createClerkClient({
    secretKey: process.env.CLERK_SECRET_KEY,
  });

  async getPrimaryEmail(clerkId: string): Promise<string | null> {
    try {
      const user = await this.clerkClient.users.getUser(clerkId);
      return user.primaryEmailAddress?.emailAddress ?? null;
    } catch (error: any) {
      const clerkMessage = error.errors?.[0]?.message || error.message;
      throw new ClerkUserError(clerkMessage);
    }
  }
  async updateProfileMetadata(
    clerkId: string,
    profile: UserProfileUpdate,
  ): Promise<void> {
    await this.clerkClient.users.updateUserMetadata(clerkId, {
      publicMetadata: {
        firstName: profile.firstName,
        lastName: profile.lastName,
        title: profile.title,
        departmentId: profile.departmentId,
      },
    });
  }
}
