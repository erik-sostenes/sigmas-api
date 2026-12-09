import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
  ForbiddenException,
  Inject,
} from '@nestjs/common';
import { verifyToken } from '@clerk/backend';
import type { Pool } from 'mariadb';
import { MARIADB_POOL } from '../../mariadb/mariadb.connection';

@Injectable()
export class ClerkAuthGuard implements CanActivate {

  constructor(@Inject(MARIADB_POOL) private readonly pool: Pool) { }
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();

    const authHeader = request.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedException(
        'Token no proporcionado o formato inválido',
      );
    }

    const token = authHeader.split(' ')[1];

    const payload = await verifyToken(token, {
      secretKey: process.env.CLERK_SECRET_KEY,
      authorizedParties: process.env.ORIGINS?.split(',')
        .map((origin) => origin.trim())
        .filter((origin) => origin.length > 0),
    }).catch(() => {
      throw new UnauthorizedException('Token inválido o expirado');
    });

    const inactiveUsers = await this.pool.execute<Array<{ inactive: number }>>(
      'SELECT 1 AS inactive FROM users WHERE clerk_id = ? AND is_active = FALSE LIMIT 1',
      [payload.sub],
    );

    if (inactiveUsers.length > 0) {
      throw new ForbiddenException({
        statusCode: 403,
        error: 'UserInactiveError',
        message: 'Tu cuenta está desactivada. Contacta al administrador.',
      });
    }

    request.auth = {
      userId: payload.sub,
      sessionClaims: payload,
    };
    return true;
  }
}