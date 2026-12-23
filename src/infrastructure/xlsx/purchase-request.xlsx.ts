import { Injectable } from '@nestjs/common';
import type { Worksheet } from 'exceljs';
import type { PurchaseOrderTotals } from '../../business/purchase-order.model';
import type { RequestForm } from '../../business/request-form';
import type { RequestHeaderRef } from '../../business/request-header';
import {
  type CellOptions,
  HEADER_PLACEHOLDER_TEXT,
  TOTAL_LINES,
  addPlaceholder,
  createSheet,
  fitRowHeight,
  formatDateValue,
  outlineRange,
  setCell,
  sumWidths,
  toBuffer,
} from './xlsx-layout';

// Formato oficial de la Solicitud de Materiales y/o Servicios, página 1,
// campos 1 a 27, con la misma distribución que el formato impreso.
// Las columnas se agrupan en tres tercios iguales (A-C, D-E y F-H) para los
// recuadros de firmas; la tabla usa A Partida, B Cantidad, C Unidad,
// D-G Descripción y H Importe.
const COLUMN_WIDTHS = [14, 10, 10, 17, 17, 8, 10, 16];
const LAST_COL = COLUMN_WIDTHS.length;
const DESCRIPTION = { col: 4, toCol: 7 };
const AMOUNT_COL = LAST_COL;
// Cabecera: etiqueta en A-C, dato en D-F, "CLAVE:" en G y la clave en H.
const HEADER_VALUE = { col: 4, toCol: 6 };
const KEY_LABEL_COL = 7;
// Mínimo de renglones de la tabla, como en el formato impreso.
const MIN_LINE_ROWS = 6;
const SIGNATURE_BOX_ROWS = 3;
const WRITING_ROW_HEIGHT = 18;

const LINE: Partial<CellOptions> = { underlined: true, horizontal: 'center' };
// Campos 3 a 7: el dato inicia al borde de su línea y todo el renglón se apoya en ella.
const HEADER_LINE: Partial<CellOptions> = {
  ...LINE,
  horizontal: 'left',
  vertical: 'bottom',
};

const LINE_HEADERS: { text: string; col: number; toCol?: number }[] = [
  { text: 'PARTIDA PRESUPUESTAL', col: 1 },
  { text: 'CANTIDAD', col: 2 },
  { text: 'UNIDAD DE MEDIDA', col: 3 },
  { text: 'DESCRIPCIÓN CLARA Y PRECISA', ...DESCRIPTION },
  { text: 'IMPORTE', col: AMOUNT_COL },
];

// Mismos renglones que TOTAL_LINES, con el texto del formato de la solicitud.
const TOTAL_LABELS: Record<keyof PurchaseOrderTotals, string> = {
  subtotal: 'IMPORTE',
  iva: 'IVA',
  retentionIva: 'RETENCIÓN DE IVA',
  retentionIsr: 'RETENCIÓN DE ISR',
  total: 'TOTAL',
};

// Campos 22 a 27: recuadros de firmas en dos filas de tres.
const SIGNATURE_COLUMNS = [
  { col: 1, toCol: 3 },
  { col: 4, toCol: 5 },
  { col: 6, toCol: 8 },
];

@Injectable()
export class PurchaseRequestXlsx {
  async build(form: RequestForm): Promise<Buffer> {
    const { workbook, sheet } = createSheet(
      'Solicitud',
      COLUMN_WIDTHS,
      'portrait',
    );
    // La página 1 se imprime y se firma en una sola hoja; el reverso va atrás.
    sheet.pageSetup.fitToHeight = 1;

    let row = addPlaceholder(sheet, 1, HEADER_PLACEHOLDER_TEXT) + 1;
    row = this.writeFolio(sheet, row, form) + 1;
    row = this.writeHeaderData(sheet, row, form) + 1;
    row = this.writeLines(sheet, row, form);
    row = this.writeTotals(sheet, row, form) + 1;
    row = this.writeIsos(sheet, row, form) + 1;
    row = this.writeJustification(sheet, row, form) + 1;
    this.writeSignatures(sheet, row, form);

    return await toBuffer(workbook);
  }

  // Campos 1 y 2.
  private writeFolio(sheet: Worksheet, row: number, form: RequestForm): number {
    const values = [
      ['FOLIO', form.folio],
      ['FECHA', formatDateValue(form.createdAt)],
    ];
    values.forEach(([label, value], index) => {
      setCell(sheet, {
        row: row + index,
        col: KEY_LABEL_COL,
        value: label,
        bold: true,
        horizontal: 'right',
      });
      setCell(sheet, { row: row + index, col: LAST_COL, value, ...LINE });
    });
    return row + values.length;
  }

  // Campos 3 a 11: con más de una fila, la regla VARIOS (CC-08) ya viene aplicada.
  private writeHeaderData(
    sheet: Worksheet,
    row: number,
    form: RequestForm,
  ): number {
    const lines: { label: string; ref: RequestHeaderRef | null }[] = [
      { label: 'ÁREA SOLICITANTE:', ref: null },
      { label: 'PRESUPUESTO A AFECTAR:', ref: form.fundingSource },
      { label: 'COMPONENTE:', ref: form.component },
      { label: 'ACTIVIDAD:', ref: form.activity },
      { label: 'UNIDAD ADMINISTRATIVA:', ref: form.administrativeUnit },
    ];

    lines.forEach(({ label, ref }, index) => {
      const current = row + index;
      const value = ref ? ref.name : form.requestingArea;
      setCell(sheet, {
        row: current,
        col: 1,
        toCol: HEADER_VALUE.col - 1,
        value: label,
        bold: true,
        vertical: 'bottom',
      });
      setCell(sheet, { row: current, ...HEADER_VALUE, value, ...HEADER_LINE });
      if (ref) {
        setCell(sheet, {
          row: current,
          col: KEY_LABEL_COL,
          value: 'CLAVE:',
          bold: true,
          horizontal: 'right',
          vertical: 'bottom',
        });
        setCell(sheet, {
          row: current,
          col: LAST_COL,
          value: ref.code,
          ...LINE,
          vertical: 'bottom',
        });
      }
      fitRowHeight(sheet, current, [
        {
          text: value,
          width: sumWidths(
            COLUMN_WIDTHS.slice(HEADER_VALUE.col - 1, HEADER_VALUE.toCol),
          ),
        },
      ]);
    });
    return row + lines.length;
  }

  // Campos 12 a 16: un renglón por partida, con su importe final sin IVA.
  private writeLines(sheet: Worksheet, row: number, form: RequestForm): number {
    setCell(sheet, {
      row,
      col: 1,
      toCol: LAST_COL,
      value: 'DESCRIPCIÓN DETALLADA DEL BIEN Y/O SERVICIO',
      header: true,
    });
    LINE_HEADERS.forEach(({ text, col, toCol }) => {
      setCell(sheet, { row: row + 1, col, toCol, value: text, header: true });
    });
    fitRowHeight(
      sheet,
      row + 1,
      LINE_HEADERS.map(({ text, col, toCol }) => ({
        text,
        width: sumWidths(COLUMN_WIDTHS.slice(col - 1, toCol ?? col)),
      })),
    );

    const descriptionWidth = sumWidths(
      COLUMN_WIDTHS.slice(DESCRIPTION.col - 1, DESCRIPTION.toCol),
    );
    const rows = Math.max(MIN_LINE_ROWS, form.items.length);
    for (let index = 0; index < rows; index++) {
      const current = row + 2 + index;
      const item = form.items[index];
      const cells: CellOptions[] = [
        { row: current, col: 1, value: item?.budgetItem ?? '' },
        { row: current, col: 2, value: item?.quantity ?? '' },
        { row: current, col: 3, value: item?.measurementUnit ?? '' },
        {
          row: current,
          ...DESCRIPTION,
          value: item?.description ?? '',
          horizontal: 'left',
        },
        {
          row: current,
          col: AMOUNT_COL,
          value: item?.amount ?? '',
          money: true,
        },
      ];
      cells.forEach((cell) =>
        setCell(sheet, { horizontal: 'center', ...cell, bordered: true }),
      );
      if (item) {
        fitRowHeight(sheet, current, [
          { text: item.description, width: descriptionWidth },
        ]);
      }
    }
    return row + 2 + rows;
  }

  // Campos 16 a 20: importe, impuestos, retenciones y total finales.
  private writeTotals(
    sheet: Worksheet,
    row: number,
    form: RequestForm,
  ): number {
    const { totals } = form;
    TOTAL_LINES.forEach(({ key }, index) => {
      const current = row + index;
      setCell(sheet, {
        row: current,
        col: DESCRIPTION.toCol - 1,
        toCol: DESCRIPTION.toCol,
        value: TOTAL_LABELS[key],
        bold: key !== 'total',
        bordered: true,
        horizontal: key === 'total' ? 'center' : 'left',
      });
      setCell(sheet, {
        row: current,
        col: AMOUNT_COL,
        value: totals[key],
        money: true,
        bordered: true,
        bold: key === 'total',
      });
    });
    return row + TOTAL_LINES.length;
  }

  // Normas ISO, una por renglón, arriba de la justificación (decisión 22-dic).
  private writeIsos(sheet: Worksheet, row: number, form: RequestForm): number {
    setCell(sheet, {
      row,
      col: 1,
      toCol: LAST_COL,
      value: 'NORMAS ISO:',
      bold: true,
    });
    form.isos.forEach((iso, index) => {
      const current = row + 1 + index;
      setCell(sheet, {
        row: current,
        col: 1,
        toCol: LAST_COL,
        value: iso,
        horizontal: 'left',
      });
      fitRowHeight(sheet, current, [
        { text: iso, width: sumWidths(COLUMN_WIDTHS) },
      ]);
    });
    const lastRow = row + form.isos.length;
    outlineRange(sheet, { row, col: 1, toRow: lastRow, toCol: LAST_COL });
    return lastRow + 1;
  }

  // Campo 21.
  private writeJustification(
    sheet: Worksheet,
    row: number,
    form: RequestForm,
  ): number {
    setCell(sheet, {
      row,
      col: 1,
      toCol: LAST_COL,
      value: 'JUSTIFICACIÓN:',
      bold: true,
    });
    setCell(sheet, {
      row: row + 1,
      col: 1,
      toCol: LAST_COL,
      value: form.justification,
      horizontal: 'left',
    });
    fitRowHeight(sheet, row + 1, [
      { text: form.justification, width: sumWidths(COLUMN_WIDTHS) },
    ]);
    outlineRange(sheet, { row, col: 1, toRow: row + 1, toCol: LAST_COL });
    return row + 2;
  }

  // Campos 22 a 27: recuadros para firmar a mano, con el nombre precargado
  // cuando el sistema lo conoce.
  private writeSignatures(
    sheet: Worksheet,
    row: number,
    form: RequestForm,
  ): number {
    let current = row;
    for (const signatures of form.signatures) {
      const lineRow = current + 1 + SIGNATURE_BOX_ROWS;
      const lastRow = lineRow + 1;
      signatures.forEach(({ title, position, name }, index) => {
        const range = SIGNATURE_COLUMNS[index];
        setCell(sheet, {
          row: current,
          ...range,
          value: title,
          bold: true,
          horizontal: 'center',
        });
        setCell(sheet, {
          row: lineRow,
          ...range,
          value: name,
          ...LINE,
        });
        setCell(sheet, {
          row: lastRow,
          ...range,
          value: position,
          horizontal: 'center',
          vertical: 'top',
        });
        outlineRange(sheet, { row: current, ...range, toRow: lastRow });
      });
      for (let r = current + 1; r <= lineRow; r++) {
        sheet.getRow(r).height = WRITING_ROW_HEIGHT;
      }
      fitRowHeight(
        sheet,
        lastRow,
        signatures.map(({ position }, index) => ({
          text: position,
          width: sumWidths(
            COLUMN_WIDTHS.slice(
              SIGNATURE_COLUMNS[index].col - 1,
              SIGNATURE_COLUMNS[index].toCol,
            ),
          ),
        })),
      );
      current = lastRow + 2;
    }
    return current;
  }
}
