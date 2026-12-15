import { Injectable } from '@nestjs/common';
import type { Worksheet } from 'exceljs';
import type {
  ProviderEvaluationReport,
  ProviderEvaluationReportRow,
} from '../../business/provider-evaluation-report';
import {
  HEADER_PLACEHOLDER_TEXT,
  SIGNATURES_PLACEHOLDER_TEXT,
  addPlaceholder,
  createSheet,
  fitRowHeight,
  setCell,
  toBuffer,
} from './xlsx-layout';

// Formato oficial del Reporte de Evaluación a Proveedores (campos 1 a 5).
// Columnas: Proveedores, 5 criterios de evaluación, Total y Resultado.
const COLUMN_WIDTHS = [30, 10, 14, 15, 15, 17, 9, 15];
const LAST_COL = COLUMN_WIDTHS.length;
const REPORT_TITLE = 'REPORTE DE EVALUACIÓN A PROVEEDORES';
const VALUE_SUBHEADER = 'VALOR';
const SUBHEADER_ROW_HEIGHT = 18;

const CRITERION_HEADERS: { col: number; label: string }[] = [
  { col: 2, label: 'PRECIO' },
  { col: 3, label: 'TIEMPO DE ENTREGA DEL BIEN O SERVICIO' },
  { col: 4, label: 'TIEMPO DE RESPUESTA EN LA INFORMACIÓN' },
  { col: 5, label: 'FINANCIAMIENTO' },
  {
    col: 6,
    label: 'GARANTÍA EN CASO DE ALGÚN DEFECTO O VICIO OCULTO DE FABRICACIÓN',
  },
];

const MERGED_HEADER_COLUMNS: { col: number; label: string }[] = [
  { col: 1, label: 'PROVEEDORES' },
  { col: 7, label: 'TOTAL' },
  { col: 8, label: 'RESULTADO' },
];

@Injectable()
export class ProviderEvaluationReportXlsx {
  async build(report: ProviderEvaluationReport): Promise<Buffer> {
    const { workbook, sheet } = createSheet(
      'Evaluación proveedores',
      COLUMN_WIDTHS,
      'portrait',
    );

    let row = addPlaceholder(sheet, 1, HEADER_PLACEHOLDER_TEXT) + 1;
    const titleStartRow = row;
    row = this.writeTitle(sheet, row, report.periodLabel) + 1;
    row = this.writeTableHeader(sheet, row, titleStartRow);
    row = this.writeRows(sheet, row, report.rows);
    addPlaceholder(sheet, row + 1, SIGNATURES_PLACEHOLDER_TEXT);

    return await toBuffer(workbook);
  }

  private writeTitle(
    sheet: Worksheet,
    row: number,
    periodLabel: string,
  ): number {
    setCell(sheet, {
      row,
      col: 1,
      toCol: LAST_COL,
      value: REPORT_TITLE,
      bold: true,
      horizontal: 'center',
    });
    setCell(sheet, {
      row: row + 1,
      col: 1,
      toCol: LAST_COL,
      value: periodLabel,
      bold: true,
      horizontal: 'center',
    });
    return row + 2;
  }

  private writeTableHeader(
    sheet: Worksheet,
    row: number,
    titleStartRow: number,
  ): number {
    const subheaderRow = row + 1;

    for (const { col, label } of MERGED_HEADER_COLUMNS) {
      setCell(sheet, {
        row,
        col,
        toRow: subheaderRow,
        value: label,
        header: true,
      });
    }

    for (const { col, label } of CRITERION_HEADERS) {
      setCell(sheet, { row, col, value: label, header: true });
      setCell(sheet, {
        row: subheaderRow,
        col,
        value: VALUE_SUBHEADER,
        header: true,
      });
    }

    fitRowHeight(
      sheet,
      row,
      CRITERION_HEADERS.map(({ col, label }) => ({
        text: label,
        width: COLUMN_WIDTHS[col - 1],
      })),
    );
    sheet.getRow(subheaderRow).height = SUBHEADER_ROW_HEIGHT;
    sheet.pageSetup.printTitlesRow = `${titleStartRow}:${subheaderRow}`;

    return subheaderRow + 1;
  }

  private writeRows(
    sheet: Worksheet,
    row: number,
    rows: ProviderEvaluationReportRow[],
  ): number {
    rows.forEach((item, index) => {
      const current = row + index;
      const values: (string | number)[] = [
        item.providerName,
        item.precio,
        item.tiempoEntrega,
        item.tiempoRespuesta,
        item.financiamiento,
        item.garantia,
        item.total,
        item.result,
      ];

      values.forEach((value, colIndex) => {
        setCell(sheet, {
          row: current,
          col: colIndex + 1,
          value,
          bordered: true,
          horizontal: colIndex === 0 ? 'left' : 'center',
        });
      });

      fitRowHeight(sheet, current, [
        { text: item.providerName, width: COLUMN_WIDTHS[0] },
      ]);
    });

    return row + rows.length;
  }
}
