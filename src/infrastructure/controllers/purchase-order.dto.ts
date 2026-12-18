import {
  IsDateString,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { DELIVERY_ADDRESS_MAX_LENGTH } from '../../business/purchase-order.model';

export class CreatePurchaseOrderDto {
  @IsUUID('all', { message: 'purchaseRequestId debe ser un UUID válido.' })
  purchaseRequestId: string;

  @IsString({ message: 'deliveryAddress debe ser texto.' })
  @MinLength(1, { message: 'deliveryAddress es obligatorio.' })
  @MaxLength(DELIVERY_ADDRESS_MAX_LENGTH, {
    message: `deliveryAddress no puede exceder ${DELIVERY_ADDRESS_MAX_LENGTH} caracteres.`,
  })
  deliveryAddress: string;

  // Solo se manda si el Cuadro Comparativo no tiene fecha de entrega.
  @IsOptional()
  @ValidateIf((o: CreatePurchaseOrderDto) => o.deliveryDate !== null)
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'deliveryDate debe tener formato YYYY-MM-DD.',
  })
  @IsDateString(
    { strict: true },
    { message: 'deliveryDate debe ser una fecha válida.' },
  )
  deliveryDate?: string | null;
}
