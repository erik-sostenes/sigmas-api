import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpStatus,
} from '@nestjs/common';
import type { Response } from 'express';
import { InvalidReportPeriodError } from '../../business/report-period.errors';

// Periodo inválido en cualquier reporte (Evaluación de Proveedores, RAAS).
@Catch(InvalidReportPeriodError)
export class ReportPeriodExceptionFilter implements ExceptionFilter {
  catch(error: InvalidReportPeriodError, host: ArgumentsHost): void {
    const res = host.switchToHttp().getResponse<Response>();
    res.status(HttpStatus.BAD_REQUEST).json({
      statusCode: HttpStatus.BAD_REQUEST,
      error: error.name,
      message: error.message,
    });
  }
}
