import {
  IsArray,
  IsDateString,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { DELIVERY_ADDRESS_MAX_LENGTH } from '../../business/purchase-order.model';

export class PurchaseOrderUnitPriceDto {
  @IsUUID('all', { message: 'productItemId debe ser un UUID válido.' })
  productItemId: string;

  @IsNumber(
    { maxDecimalPlaces: 2 },
    { message: 'unitPrice debe tener máximo 2 decimales.' },
  )
  @Min(0, { message: 'unitPrice debe ser mayor o igual a 0.' })
  unitPrice: number;
}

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

  // Sin Cuadro: precios capturados o corregidos por renglón.
  @IsOptional()
  @IsArray({ message: 'unitPrices debe ser un arreglo.' })
  @ValidateNested({ each: true })
  @Type(() => PurchaseOrderUnitPriceDto)
  unitPrices?: PurchaseOrderUnitPriceDto[];

  // Solo en Compra de mostrador.
  @IsOptional()
  @IsNumber(
    { maxDecimalPlaces: 2 },
    { message: 'iva debe tener máximo 2 decimales.' },
  )
  @Min(0, { message: 'iva debe ser mayor o igual a 0.' })
  iva?: number;

  @IsOptional()
  @IsNumber(
    { maxDecimalPlaces: 2 },
    { message: 'retentionIva debe tener máximo 2 decimales.' },
  )
  @Min(0, { message: 'retentionIva debe ser mayor o igual a 0.' })
  retentionIva?: number;

  @IsOptional()
  @IsNumber(
    { maxDecimalPlaces: 2 },
    { message: 'retentionIsr debe tener máximo 2 decimales.' },
  )
  @Min(0, { message: 'retentionIsr debe ser mayor o igual a 0.' })
  retentionIsr?: number;
}
