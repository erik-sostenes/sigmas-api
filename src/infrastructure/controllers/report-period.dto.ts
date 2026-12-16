import { IsNotEmpty, IsString, Matches } from 'class-validator';
import { ISO_DATE_PATTERN } from '../../business/report-period';

export class ReportPeriodQueryDto {
  @IsNotEmpty({ message: 'La fecha inicial es obligatoria.' })
  @IsString({ message: 'La fecha inicial no es válida.' })
  @Matches(ISO_DATE_PATTERN, { message: 'La fecha inicial no es válida.' })
  startDate: string;

  @IsNotEmpty({ message: 'La fecha final es obligatoria.' })
  @IsString({ message: 'La fecha final no es válida.' })
  @Matches(ISO_DATE_PATTERN, { message: 'La fecha final no es válida.' })
  endDate: string;
}
