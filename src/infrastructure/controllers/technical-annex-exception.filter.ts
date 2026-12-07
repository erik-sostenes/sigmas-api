import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpStatus,
} from '@nestjs/common';
import type { Response } from 'express';
import {
  TechnicalAnnexAlreadyExistsError,
  TechnicalAnnexDomainError,
  TechnicalAnnexMultipleComponentsError,
  TechnicalAnnexNotFoundError,
  TechnicalAnnexReadOnlyError,
  TechnicalAnnexRequestInvalidError,
  TechnicalAnnexValidationError,
} from '../../business/technical-annex.errors';

/** Traduce errores de dominio del Anexo Técnico a respuestas HTTP consistentes. */
@Catch(TechnicalAnnexDomainError)
export class TechnicalAnnexExceptionFilter implements ExceptionFilter {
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
    if (error instanceof TechnicalAnnexNotFoundError) {
      return HttpStatus.NOT_FOUND;
    }
    if (
      error instanceof TechnicalAnnexAlreadyExistsError ||
      error instanceof TechnicalAnnexReadOnlyError ||
      error instanceof TechnicalAnnexRequestInvalidError ||
      error instanceof TechnicalAnnexMultipleComponentsError
    ) {
      return HttpStatus.CONFLICT;
    }
    if (error instanceof TechnicalAnnexValidationError) {
      return HttpStatus.BAD_REQUEST;
    }
    return HttpStatus.BAD_REQUEST;
  }
}
