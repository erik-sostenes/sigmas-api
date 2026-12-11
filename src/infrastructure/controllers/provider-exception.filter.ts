import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpStatus,
} from '@nestjs/common';
import type { Response } from 'express';
import {
  InvalidProviderFieldError,
  ProviderDomainError,
  ProviderNotFoundError,
  ProviderRfcAlreadyExistsError,
} from '../../business/provider.errors';

@Catch(ProviderDomainError)
export class ProviderExceptionFilter implements ExceptionFilter {
  catch(error: Error, host: ArgumentsHost): void {
    const res = host.switchToHttp().getResponse<Response>();
    const status = this.getHttpStatus(error);

    res.status(status).json({
      statusCode: status,
      error: error.name,
      message: error.message,
    });
  }

  private getHttpStatus(error: Error): number {
    if (error instanceof ProviderNotFoundError) {
      return HttpStatus.NOT_FOUND;
    }
    if (error instanceof ProviderRfcAlreadyExistsError) {
      return HttpStatus.CONFLICT;
    }
    if (error instanceof InvalidProviderFieldError) {
      return HttpStatus.BAD_REQUEST;
    }
    return HttpStatus.INTERNAL_SERVER_ERROR;
  }
}
