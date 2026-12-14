import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpStatus,
} from '@nestjs/common';
import type { Response } from 'express';
import {
  PurchaseOrderAlreadyExistsError,
  PurchaseOrderDomainError,
  PurchaseOrderNotFoundError,
  PurchaseOrderRequestInvalidError,
} from '../../business/purchase-order.errors';

@Catch(PurchaseOrderDomainError)
export class PurchaseOrderExceptionFilter implements ExceptionFilter {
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
    if (error instanceof PurchaseOrderNotFoundError) {
      return HttpStatus.NOT_FOUND;
    }
    if (
      error instanceof PurchaseOrderAlreadyExistsError ||
      error instanceof PurchaseOrderRequestInvalidError
    ) {
      return HttpStatus.CONFLICT;
    }
    return HttpStatus.BAD_REQUEST;
  }
}
