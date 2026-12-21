import { Injectable } from '@nestjs/common';
import type { Worksheet } from 'exceljs';
import type {
  ConsolidatedTechnicalAnnexView,
  TechnicalAnnexDetailView,
  TechnicalAnnexPreviewRow,
} from '../../business/technical-annex.ports';
import {
  type CellOptions,
  HEADER_PLACEHOLDER_TEXT,
  addPlaceholder,
  createSheet,
  fitRowHeight,
  setCell,
  toBuffer,
} from './xlsx-layout';

// Formato oficial del Anexo Técnico: campos 1 a 14 más la columna
// "MES DE PROGRAMACIÓN DEL RECURSO" del ejemplo real (AT-19), y debajo de la
// tabla los renglones de SUBTOTAL, IVA y TOTAL. Sin renglón de números de campo
// ni firmas (AT-20).
interface AnnexColumn {
  header: string;
  width: number;
  value: (row: TechnicalAnnexPreviewRow) => string | number;
  horizontal?: CellOptions['horizontal'];
  money?: boolean;
}

const COLUMNS: AnnexColumn[] = [
  { header: 'CLAVE DE COMPONENTE', width: 12, value: (r) => r.componentCode },
  { header: 'CLAVE DE ACTIVIDAD', width: 11, value: (r) => r.activityCode },
  {
    header: 'CLAVE UNIDAD RESPONSABLE',
    width: 13,
    value: (r) => r.administrativeUnitCode,
  },
  {
    header: 'PRESUPUESTO A AFECTAR',
    width: 13,
    value: (r) => r.fundingSourceName,
  },
  {
    header: 'NÚMERO DE PARTIDA DEL COG',
    width: 11,
    value: (r) => r.budgetItemCode,
  },
  { header: 'CANTIDAD', width: 10, value: (r) => r.quantity },
  { header: 'UNIDAD', width: 11, value: (r) => r.measurementUnitName },
  {
    header: 'ESPECIFICACIONES TÉCNICAS',
    width: 55,
    value: (r) => r.technicalSpecifications,
    horizontal: 'left',
  },
  { header: 'P.U.', width: 12, value: (r) => r.unitPrice, money: true },
  { header: 'IMPORTE', width: 13, value: (r) => r.amount, money: true },
  {
    header: 'NOMBRE DEL SOLICITANTE',
    width: 22,
    value: (r) => r.requesterFullName,
  },
  { header: 'P.E.', width: 16, value: (r) => r.educationalProgram },
  { header: 'CLAVE DE PROYECTO', width: 12, value: (r) => r.projectCode },
  { header: 'NOMBRE DEL PROYECTO', width: 22, value: (r) => r.projectName },
  {
    header: 'MES DE PROGRAMACIÓN DEL RECURSO',
    width: 16,
    value: (r) => r.resourceScheduleMonthLabel,
  },
];

const UNIT_PRICE_COL = 9;
const AMOUNT_COL = 10;

interface AnnexTotals {
  subtotal: number;
  iva: number;
  total: number;
}

@Injectable()
export class TechnicalAnnexXlsx {
  async build(annex: TechnicalAnnexDetailView): Promise<Buffer> {
    return await this.buildSheet(annex.previewRows, {
      subtotal: annex.subtotal,
      iva: annex.iva,
      total: annex.total,
    });
  }

  async buildConsolidated(
    consolidated: ConsolidatedTechnicalAnnexView,
  ): Promise<Buffer> {
    return await this.buildSheet(consolidated.previewRows, {
      subtotal: consolidated.subtotal,
      iva: consolidated.iva,
      total: consolidated.total,
    });
  }

  private async buildSheet(
    previewRows: TechnicalAnnexPreviewRow[],
    totals: AnnexTotals,
  ): Promise<Buffer> {
    const { workbook, sheet } = createSheet(
      'Anexo técnico',
      COLUMNS.map(({ width }) => width),
    );

    const row = addPlaceholder(sheet, 1, HEADER_PLACEHOLDER_TEXT) + 1;
    this.writeHeaders(sheet, row);
    this.writeRows(sheet, row + 1, previewRows);
    this.writeTotals(sheet, row + 1 + previewRows.length, totals);

    return await toBuffer(workbook);
  }

  private writeHeaders(sheet: Worksheet, row: number): void {
    COLUMNS.forEach(({ header }, index) => {
      setCell(sheet, { row, col: index + 1, value: header, header: true });
    });
    fitRowHeight(
      sheet,
      row,
      COLUMNS.map(({ header, width }) => ({ text: header, width })),
    );
  }

  // Un renglón por partida, en el orden de la solicitud (AT-13). Los campos
  // de nivel documento se repiten en cada renglón (AT-17).
  private writeRows(
    sheet: Worksheet,
    row: number,
    rows: TechnicalAnnexPreviewRow[],
  ): void {
    rows.forEach((data, index) => {
      const current = row + index;
      COLUMNS.forEach(({ value, horizontal, money }, colIndex) => {
        setCell(sheet, {
          row: current,
          col: colIndex + 1,
          value: value(data),
          horizontal: horizontal ?? 'center',
          money,
          bordered: true,
        });
      });
      fitRowHeight(
        sheet,
        current,
        COLUMNS.filter(({ money }) => !money).map(({ value, width }) => ({
          text: String(value(data)),
          width,
        })),
      );
    });
  }

  private writeTotals(
    sheet: Worksheet,
    row: number,
    totals: AnnexTotals,
  ): void {
    const lines: { label: string; value: number; isTotal?: boolean }[] = [
      { label: 'SUBTOTAL', value: totals.subtotal },
      { label: 'IVA', value: totals.iva },
      { label: 'TOTAL', value: totals.total, isTotal: true },
    ];
    lines.forEach(({ label, value, isTotal }, index) => {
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
        col: AMOUNT_COL,
        value,
        money: true,
        bordered: true,
        bold: Boolean(isTotal),
      });
    });
  }
}
