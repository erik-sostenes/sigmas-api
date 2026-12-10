import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Response } from 'express';
import {
  ActivityAlreadyHasLeaderError,
  ClerkUserError,
  InvalidUserActivitiesRoleError,
  LeaderUserRequiresActivitiesError,
  UserActivitiesNotFoundError,
  UserAlreadyExistsError,
  UserDepartmentNotFoundError,
  UserEmailConflictError,
  UserNotCreatedError,
  UserNotRegisteredError,
  UserRolesNotFoundError,
  UserNotFoundError,
  UserRoleAlreadyOccupiedError,
  UserDeactivationBlockedError,
  UserRoleTransferBlockedError,
  UserRoleUpdateBlockedError,
  UserActivityLeadershipBlockedError,
  UserComponentLeadershipBlockedError,
  UserComponentNotFoundError,
  ComponentAlreadyHasLeaderError,
  InvalidUserComponentRoleError,
  InvalidUserFieldError,
} from '../../business/user.errors';

@Catch(
  UserAlreadyExistsError,
  UserEmailConflictError,
  UserDepartmentNotFoundError,
  UserRolesNotFoundError,
  UserActivitiesNotFoundError,
  InvalidUserActivitiesRoleError,
  LeaderUserRequiresActivitiesError,
  ActivityAlreadyHasLeaderError,
  UserNotCreatedError,
  UserNotRegisteredError,
  ClerkUserError,
  UserNotFoundError,
  UserRoleAlreadyOccupiedError,
  UserDeactivationBlockedError,
  UserRoleTransferBlockedError,
  UserRoleUpdateBlockedError,
  UserActivityLeadershipBlockedError,
  UserComponentLeadershipBlockedError,
  UserComponentNotFoundError,
  ComponentAlreadyHasLeaderError,
  InvalidUserComponentRoleError,
  InvalidUserFieldError,
)
export class UserExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(UserExceptionFilter.name);

  catch(error: Error, host: ArgumentsHost): void {
    const res = host.switchToHttp().getResponse<Response>();

    if (error instanceof UserAlreadyExistsError) {
      res.status(HttpStatus.OK).json({
        success: true,
        message: 'El usuario ya existe. Evento procesado idempotentemente.',
      });
      return;
    }

    let status = HttpStatus.INTERNAL_SERVER_ERROR;

    if (
      error instanceof ActivityAlreadyHasLeaderError ||
      error instanceof UserEmailConflictError ||
      error instanceof UserRoleAlreadyOccupiedError ||
      error instanceof UserDeactivationBlockedError ||
      error instanceof UserRoleTransferBlockedError ||
      error instanceof UserActivityLeadershipBlockedError ||
      error instanceof UserComponentLeadershipBlockedError ||
      error instanceof UserRoleUpdateBlockedError ||
      error instanceof ComponentAlreadyHasLeaderError
    ) {
      status = HttpStatus.CONFLICT;
    } else if (
      error instanceof UserDepartmentNotFoundError ||
      error instanceof UserRolesNotFoundError ||
      error instanceof UserActivitiesNotFoundError ||
      error instanceof InvalidUserActivitiesRoleError ||
      error instanceof LeaderUserRequiresActivitiesError ||
      error instanceof InvalidUserComponentRoleError
    ) {
      status = HttpStatus.UNPROCESSABLE_ENTITY;
    } else if (error instanceof InvalidUserFieldError) {
      status = HttpStatus.BAD_REQUEST;
    } else if (
      error instanceof UserNotFoundError ||
      error instanceof UserComponentNotFoundError
    ) {
      status = HttpStatus.NOT_FOUND;
    } else if (error instanceof UserNotRegisteredError) {
      status = HttpStatus.FORBIDDEN;
    } else if (error instanceof ClerkUserError) {
      status = HttpStatus.BAD_GATEWAY;
    }

    this.logger.warn(`[${error.name}] ${error.message}`);

    res.status(status).json({
      statusCode: status,
      error: error.name,
      message: error.message,
    });
  }
}
