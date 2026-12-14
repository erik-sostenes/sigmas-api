import { Injectable } from '@nestjs/common';
import type { Worksheet } from 'exceljs';
import { formatMoney } from '../../business/money';
import type { PurchaseOrderView } from '../../business/purchase-order.ports';
import {
  HEADER_PLACEHOLDER_TEXT,
  SIGNATURES_PLACEHOLDER_TEXT,
  addPlaceholder,
  createSheet,
  fitRowHeight,
  formatDate,
  labeled,
  plainText,
  richText,
  setCell,
  toBuffer,
} from './xlsx-layout';

// Formato oficial de la Orden de compra, campos 1 a 21.
// Columnas: No., COG, Descripción, Unidad, Cantidad, P.U. sin IVA e Importe.
const COLUMN_WIDTHS = [6, 10, 50, 12, 12, 16, 16];
const DESCRIPTION_COL = 3;
const UNIT_PRICE_COL = 6;
const LAST_COL = COLUMN_WIDTHS.length;
// Los datos del proveedor van de A a C y los de la orden de D a G.
const ORDER_DATA_COL = 4;
const PROVIDER_WIDTH = COLUMN_WIDTHS.slice(0, ORDER_DATA_COL - 1).reduce(
  (sum, w) => sum + w,
  0,
);
const ORDER_DATA_WIDTH = COLUMN_WIDTHS.slice(ORDER_DATA_COL - 1).reduce(
  (sum, w) => sum + w,
  0,
);
const FULL_WIDTH = PROVIDER_WIDTH + ORDER_DATA_WIDTH;

const LINE_HEADERS = [
  'No.',
  'COG',
  'DESCRIPCIÓN',
  'UNIDAD DE MEDIDA',
  'CANTIDAD SOLICITADA',
  'PRECIO UNITARIO SIN IVA',
  'IMPORTE SIN IVA',
];

const TOTAL_LINES: { label: string; key: keyof PurchaseOrderView }[] = [
  { label: 'IMPORTE', key: 'subtotal' },
  { label: 'IVA', key: 'iva' },
  { label: 'RET IVA', key: 'retentionIva' },
  { label: 'RET ISR', key: 'retentionIsr' },
  { label: 'TOTAL', key: 'total' },
];

const PAYMENT_NOTE =
  'NOTA: Para el procedimiento de pago, es necesario que el presente documento esté aceptado y firmado por el proveedor.';

@Injectable()
export class PurchaseOrderXlsx {
  async build(order: PurchaseOrderView): Promise<Buffer> {
    const { workbook, sheet } = createSheet('Orden de compra', COLUMN_WIDTHS);

    let row = addPlaceholder(sheet, 1, HEADER_PLACEHOLDER_TEXT) + 1;
    row = this.writeHeaderData(sheet, row, order) + 1;
    row = this.writeLines(sheet, row, order);
    row = this.writeTotals(sheet, row, order);
    row = this.writePaymentText(sheet, row, order) + 1;
    addPlaceholder(sheet, row, SIGNATURES_PLACEHOLDER_TEXT);

    return await toBuffer(workbook);
  }

  // Campos 1 a 9: datos del proveedor a la izquierda y de la orden a la derecha.
  private writeHeaderData(
    sheet: Worksheet,
    row: number,
    order: PurchaseOrderView,
  ): number {
    const { provider } = order;
    const providerData = [
      labeled('Proveedor:', provider.name),
      labeled('R.F.C.:', provider.rfc),
      labeled('Domicilio:', provider.address ?? ''),
      labeled('Teléfono:', provider.phone ?? ''),
      labeled('Correo electrónico:', provider.email ?? ''),
    ];
    const orderData = [
      labeled('Fecha:', formatDate(order.orderDate)),
      labeled('No. de procedimiento:', order.procedureNumber),
      labeled('Domicilio de entrega:', order.deliveryAddress),
      labeled(
        'Fecha de entrega del bien o servicio:',
        formatDate(order.deliveryDate),
      ),
      '',
    ];

    setCell(sheet, {
      row,
      col: 1,
      toCol: ORDER_DATA_COL - 1,
      value: 'DATOS DEL PROVEEDOR:',
      bold: true,
    });
    providerData.forEach((value, index) => {
      const current = row + 1 + index;
      setCell(sheet, {
        row: current,
        col: 1,
        toCol: ORDER_DATA_COL - 1,
        value,
      });
      setCell(sheet, {
        row: current,
        col: ORDER_DATA_COL,
        toCol: LAST_COL,
        value: orderData[index],
      });
      fitRowHeight(sheet, current, [
        { text: plainText(value), width: PROVIDER_WIDTH },
        { text: plainText(orderData[index]), width: ORDER_DATA_WIDTH },
      ]);
    });
    return row + 1 + providerData.length;
  }

  // Campos 10 a 16: un renglón por artículo.
  private writeLines(
    sheet: Worksheet,
    row: number,
    order: PurchaseOrderView,
  ): number {
    LINE_HEADERS.forEach((value, index) => {
      setCell(sheet, { row, col: index + 1, value, header: true });
    });
    fitRowHeight(sheet, row, [
      {
        text: LINE_HEADERS[UNIT_PRICE_COL - 1],
        width: COLUMN_WIDTHS[UNIT_PRICE_COL - 1],
      },
    ]);

    order.lines.forEach((line, index) => {
      const current = row + 1 + index;
      const values = [
        index + 1,
        line.budgetItemCode,
        line.description,
        line.measurementUnitName,
        line.quantity,
        line.unitPrice,
        line.amount,
      ];
      values.forEach((value, col) => {
        setCell(sheet, {
          row: current,
          col: col + 1,
          value,
          bordered: true,
          money: col + 1 >= UNIT_PRICE_COL,
          horizontal: col + 1 === DESCRIPTION_COL ? 'left' : 'center',
        });
      });
      fitRowHeight(sheet, current, [
        { text: line.description, width: COLUMN_WIDTHS[DESCRIPTION_COL - 1] },
      ]);
    });
    return row + 1 + order.lines.length;
  }

  // Campos 16 a 20: importe, impuestos, retenciones y total.
  private writeTotals(
    sheet: Worksheet,
    row: number,
    order: PurchaseOrderView,
  ): number {
    TOTAL_LINES.forEach(({ label, key }, index) => {
      const current = row + index;
      setCell(sheet, {
        row: current,
        col: UNIT_PRICE_COL,
        value: label,
        bold: true,
        horizontal: 'right',
      });
      setCell(sheet, {
        row: current,
        col: LAST_COL,
        value: order[key] as number,
        money: true,
        bordered: true,
        bold: key === 'total',
      });
    });
    return row + TOTAL_LINES.length;
  }

  // Campo 21: importe con letra y la nota de pago.
  private writePaymentText(
    sheet: Worksheet,
    row: number,
    order: PurchaseOrderView,
  ): number {
    const paymentText = richText([
      { text: '“EL INSTITUTO”', bold: true },
      { text: ' cubrirá a ' },
      { text: '“EL PROVEEDOR”', bold: true },
      { text: ' la cantidad de ' },
      { text: formatMoney(order.total), bold: true },
      {
        text: ` (${order.amountInWords}) por concepto de pago de los bienes arriba mencionados.`,
      },
    ]);
    setCell(sheet, {
      row,
      col: 1,
      toCol: LAST_COL,
      value: paymentText,
      bordered: true,
    });
    fitRowHeight(sheet, row, [
      { text: plainText(paymentText), width: FULL_WIDTH },
    ]);

    setCell(sheet, {
      row: row + 1,
      col: 1,
      toCol: LAST_COL,
      value: PAYMENT_NOTE,
      bordered: true,
    });
    return row + 2;
  }
}
