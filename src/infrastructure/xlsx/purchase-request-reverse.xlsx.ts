import { Injectable } from '@nestjs/common';
import type { Worksheet } from 'exceljs';
import type { RequestReverseForm } from '../../business/request-reverse-form';
import {
  type CellOptions,
  createSheet,
  fitRowHeight,
  formatDate,
  outlineRange,
  setCell,
  sumWidths,
  toBuffer,
} from './xlsx-layout';

// Formato oficial de la Solicitud, página 2 (reverso), campos 28 a 30, con la
// misma distribución que el formato impreso. Lo que se llena a mano
// (recepción, sellos y factura) queda como línea o recuadro vacío.
const COLUMN_WIDTHS = [9, 9, 9, 9, 9, 9, 9, 9, 9, 9];
const LAST_COL = COLUMN_WIDTHS.length;
// Recuadros de sellos: columnas B a E y F a I.
const LEFT_STAMP = { col: 2, toCol: 5 };
const RIGHT_STAMP = { col: 6, toCol: 9 };
const STAMP_BODY_ROWS = 5;
const WRITING_ROW_HEIGHT = 24;
// Columna donde empiezan los datos del campo 28.
const DATA_COL = 4;
// Renglón BANCO / CLABE: etiqueta BANCO en A-B, dato en C-E, etiqueta CLABE en F-G y dato en H-J.
const BANK_LABEL_END = 2;
const BANK_COL = 3;
const BANK_END = 5;
const CLABE_LABEL_COL = 6;
// La CLABE (18 dígitos con espacios) necesita tres columnas para caber en un renglón.
const CLABE_COL = 8;

function spanWidth(fromCol: number, toCol: number): number {
  return sumWidths(COLUMN_WIDTHS.slice(fromCol - 1, toCol));
}
// Dato escrito sobre su línea, alineado a la izquierda como en el formato.
const LINE: Partial<CellOptions> = { underlined: true, horizontal: 'left' };

const RECEIVED_TEXT =
  'Recibí a mi entera satisfacción los bienes o servicios solicitados en este formato.';
const RESOURCES_ONLY_TEXT =
  'PARA USO EXCLUSIVO DEL DEPARTAMENTO DE RECURSOS MATERIALES Y SERVICIOS';

type Cell = Omit<CellOptions, 'row'>;

@Injectable()
export class PurchaseRequestReverseXlsx {
  async build(form: RequestReverseForm): Promise<Buffer> {
    const { workbook, sheet } = createSheet(
      'Reverso',
      COLUMN_WIDTHS,
      'portrait',
    );

    let row = this.writePayment(sheet, 2, form) + 2;
    row = this.writeReception(sheet, row) + 1;
    this.writeResourcesBox(sheet, row, form);

    return await toBuffer(workbook);
  }

  private writeRow(sheet: Worksheet, row: number, cells: Cell[]): void {
    cells.forEach((cell) => setCell(sheet, { row, ...cell }));
  }

  // Campo 28: a quién se paga, importe neto (total de la orden) y datos bancarios.
  // Las etiquetas van en A-C y los datos empiezan en D, sobre su línea.
  private writePayment(
    sheet: Worksheet,
    row: number,
    form: RequestReverseForm,
  ): number {
    this.writeRow(sheet, row, [
      {
        col: 1,
        toCol: DATA_COL - 1,
        value: 'REALIZAR PAGO A NOMBRE DE:',
        bold: true,
      },
      { col: DATA_COL, toCol: LAST_COL, value: form.providerName, ...LINE },
    ]);
    fitRowHeight(sheet, row, [
      {
        text: form.providerName,
        width: spanWidth(DATA_COL, LAST_COL),
      },
    ]);
    this.writeRow(sheet, row + 1, [
      { col: 1, toCol: DATA_COL - 1, value: 'IMPORTE NETO $', bold: true },
      {
        col: DATA_COL,
        toCol: DATA_COL + 2,
        value: form.netAmount,
        money: true,
        ...LINE,
      },
    ]);
    this.writeRow(sheet, row + 2, [
      {
        col: 1,
        toCol: LAST_COL,
        value: form.amountInWords,
        underlined: true,
        horizontal: 'center',
      },
    ]);
    fitRowHeight(sheet, row + 2, [
      {
        text: form.amountInWords,
        width: spanWidth(1, LAST_COL),
      },
    ]);
    this.writeRow(sheet, row + 3, [
      {
        col: 1,
        toCol: LAST_COL,
        value: '(Cantidad con letra)',
        horizontal: 'center',
      },
    ]);
    this.writeRow(sheet, row + 4, [
      { col: 1, toCol: BANK_LABEL_END, value: 'BANCO:' },
      { col: BANK_COL, toCol: BANK_END, value: form.bank, ...LINE },
      {
        col: CLABE_LABEL_COL,
        toCol: CLABE_COL - 1,
        value: 'CLABE INTERBANCARIA:',
        horizontal: 'right',
      },
      {
        col: CLABE_COL,
        toCol: LAST_COL,
        value: form.clabe,
        ...LINE,
      },
    ]);
    fitRowHeight(sheet, row + 4, [
      {
        text: form.bank,
        width: spanWidth(BANK_COL, BANK_END),
      },
      {
        text: form.clabe,
        width: spanWidth(CLABE_COL, LAST_COL),
      },
    ]);
    this.writeRow(sheet, row + 6, [
      {
        col: 1,
        toCol: LAST_COL,
        value: 'CORREO ELECTRÓNICO PARA CONFIRMACIÓN DE TRANSFERENCIA:',
      },
    ]);
    this.writeRow(sheet, row + 7, [
      { col: 1, toCol: LAST_COL, value: form.email, ...LINE },
    ]);
    fitRowHeight(sheet, row + 7, [
      { text: form.email, width: spanWidth(1, LAST_COL) },
    ]);
    return row + 8;
  }

  // Campo 29: recepción a entera satisfacción, se llena a mano.
  private writeReception(sheet: Worksheet, row: number): number {
    this.writeRow(sheet, row, [
      { col: 1, toCol: LAST_COL, value: RECEIVED_TEXT, italic: true },
    ]);
    const lines = ['Fecha:', 'Nombre:', 'Firma:'];
    lines.forEach((label, index) => {
      const current = row + 1 + index;
      this.writeRow(sheet, current, [
        { col: 1, value: label, vertical: 'bottom' },
        { col: 2, toCol: LAST_COL, value: '', underlined: true },
      ]);
      sheet.getRow(current).height = WRITING_ROW_HEIGHT;
    });
    const lastRow = row + lines.length + 1;
    outlineRange(sheet, { row, col: 1, toRow: lastRow, toCol: LAST_COL });
    return lastRow + 1;
  }

  // Campo 30: sellos y datos de compra de Recursos Materiales.
  private writeResourcesBox(
    sheet: Worksheet,
    row: number,
    form: RequestReverseForm,
  ): number {
    this.writeRow(sheet, row, [
      {
        col: 1,
        toCol: LAST_COL,
        value: RESOURCES_ONLY_TEXT,
        bold: true,
        italic: true,
        horizontal: 'center',
      },
    ]);

    const stampRow = row + 2;
    const stampEnd = stampRow + STAMP_BODY_ROWS;
    [
      { ...LEFT_STAMP, title: 'Sello de recibido para cotizar' },
      { ...RIGHT_STAMP, title: 'Sello de recibido para compra' },
    ].forEach(({ col, toCol, title }) => {
      setCell(sheet, {
        row: stampRow,
        col,
        toCol,
        value: title,
        bold: true,
        horizontal: 'center',
      });
      outlineRange(sheet, { row: stampRow, col, toRow: stampEnd, toCol });
    });

    const providerRow = stampEnd + 2;
    this.writeRow(sheet, providerRow, [
      { col: 2, toCol: 3, value: 'Proveedor:', bold: true },
      { col: 4, toCol: 9, value: form.providerName, ...LINE },
    ]);
    sheet.getRow(providerRow).height = WRITING_ROW_HEIGHT;

    const dates = [
      ['Fecha de pedido:', formatDate(form.orderDate), 'No. Factura:'],
      ['Fecha de entrega:', formatDate(form.deliveryDate), 'Fecha de factura:'],
    ];
    dates.forEach(([label, value, invoiceLabel], index) => {
      const current = providerRow + 1 + index;
      this.writeRow(sheet, current, [
        { col: 2, toCol: 3, value: label, bold: true },
        { col: 4, toCol: 5, value, ...LINE },
        {
          col: 6,
          toCol: 7,
          value: invoiceLabel,
          bold: true,
          horizontal: 'right',
        },
        { col: 8, toCol: 9, value: '', ...LINE },
      ]);
      sheet.getRow(current).height = WRITING_ROW_HEIGHT;
    });

    const lastRow = providerRow + dates.length + 1;
    outlineRange(sheet, { row, col: 1, toRow: lastRow, toCol: LAST_COL });
    return lastRow + 1;
  }
}
