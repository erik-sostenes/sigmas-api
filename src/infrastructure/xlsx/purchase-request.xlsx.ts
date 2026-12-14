import { Injectable } from '@nestjs/common';
import type { Worksheet } from 'exceljs';
import type { PurchaseOrderTotals } from '../../business/purchase-order.model';
import type { PurchaseRequestView } from '../../business/purchase-request.ports';
import {
  buildRequestHeader,
  type RequestHeaderRef,
} from '../../business/request-header';
import {
  HEADER_PLACEHOLDER_TEXT,
  SIGNATURES_PLACEHOLDER_TEXT,
  TOTAL_LINES,
  addPlaceholder,
  createSheet,
  fitRowHeight,
  formatDateValue,
  labeled,
  setCell,
  sumWidths,
  toBuffer,
} from './xlsx-layout';

// Formato oficial de la Solicitud de Materiales y/o Servicios, página 1,
// campos 1 a 21 (las firmas 22 a 27 se pegan en el bloque marcado).
// Columnas: Partida, Cantidad, Unidad de medida, Descripción e Importe.
const COLUMN_WIDTHS = [14, 10, 12, 50, 16];
const DESCRIPTION_COL = 4;
const LAST_COL = COLUMN_WIDTHS.length;
// Los datos de cabecera usan A-B para la etiqueta, C-D para el valor y E para la clave.
const HEADER_VALUE_COL = 3;
const FULL_WIDTH = sumWidths(COLUMN_WIDTHS);

const LINE_HEADERS = [
  'PARTIDA PRESUPUESTAL',
  'CANTIDAD',
  'UNIDAD DE MEDIDA',
  'DESCRIPCIÓN CLARA Y PRECISA',
  'IMPORTE',
];

@Injectable()
export class PurchaseRequestXlsx {
  async build(request: PurchaseRequestView): Promise<Buffer> {
    const { workbook, sheet } = createSheet(
      'Solicitud',
      COLUMN_WIDTHS,
      'portrait',
    );

    let row = addPlaceholder(sheet, 1, HEADER_PLACEHOLDER_TEXT) + 1;
    row = this.writeFolio(sheet, row, request) + 1;
    row = this.writeHeaderData(sheet, row, request) + 1;
    row = this.writeLines(sheet, row, request);
    row = this.writeTotals(sheet, row, request) + 1;
    row = this.writeJustification(sheet, row, request) + 1;
    addPlaceholder(sheet, row, SIGNATURES_PLACEHOLDER_TEXT);

    return await toBuffer(workbook);
  }

  // Campos 1 y 2.
  private writeFolio(
    sheet: Worksheet,
    row: number,
    request: PurchaseRequestView,
  ): number {
    const values = [
      labeled('FOLIO:', request.folio),
      labeled('FECHA:', formatDateValue(request.createdAt)),
    ];
    values.forEach((value, index) => {
      setCell(sheet, {
        row: row + index,
        col: DESCRIPTION_COL,
        toCol: LAST_COL,
        value,
        horizontal: 'right',
      });
    });
    return row + values.length;
  }

  // Campos 3 a 11: con más de una fila, la regla VARIOS (CC-08).
  private writeHeaderData(
    sheet: Worksheet,
    row: number,
    request: PurchaseRequestView,
  ): number {
    const header = buildRequestHeader(request.components);
    const lines: { label: string; ref: RequestHeaderRef | null }[] = [
      { label: 'ÁREA SOLICITANTE:', ref: null },
      { label: 'PRESUPUESTO A AFECTAR:', ref: header.fundingSource },
      { label: 'COMPONENTE:', ref: header.component },
      { label: 'ACTIVIDAD:', ref: header.activity },
      { label: 'UNIDAD ADMINISTRATIVA:', ref: header.administrativeUnit },
    ];

    lines.forEach(({ label, ref }, index) => {
      const current = row + index;
      const value = ref ? ref.name : request.requester.department.name;
      setCell(sheet, {
        row: current,
        col: 1,
        toCol: HEADER_VALUE_COL - 1,
        value: label,
        bold: true,
      });
      setCell(sheet, {
        row: current,
        col: HEADER_VALUE_COL,
        toCol: DESCRIPTION_COL,
        value,
      });
      if (ref) {
        setCell(sheet, {
          row: current,
          col: LAST_COL,
          value: labeled('CLAVE:', ref.code),
        });
      }
      fitRowHeight(sheet, current, [
        {
          text: value,
          width: sumWidths(
            COLUMN_WIDTHS.slice(HEADER_VALUE_COL - 1, DESCRIPTION_COL),
          ),
        },
      ]);
    });
    return row + lines.length;
  }

  // Campos 12 a 16: un renglón por partida, con su importe final sin IVA.
  private writeLines(
    sheet: Worksheet,
    row: number,
    request: PurchaseRequestView,
  ): number {
    setCell(sheet, {
      row,
      col: 1,
      toCol: LAST_COL,
      value: 'DESCRIPCIÓN DETALLADA DEL BIEN Y/O SERVICIO',
      header: true,
    });
    LINE_HEADERS.forEach((value, index) => {
      setCell(sheet, { row: row + 1, col: index + 1, value, header: true });
    });
    fitRowHeight(
      sheet,
      row + 1,
      LINE_HEADERS.map((text, index) => ({
        text,
        width: COLUMN_WIDTHS[index],
      })),
    );

    request.productItems.forEach((item, index) => {
      const current = row + 2 + index;
      const values = [
        item.budgetItem.code,
        item.quantity,
        item.measurementUnit.name,
        item.description,
        item.finalAmount,
      ];
      values.forEach((value, col) => {
        setCell(sheet, {
          row: current,
          col: col + 1,
          value,
          bordered: true,
          money: col + 1 === LAST_COL,
          horizontal: col + 1 === DESCRIPTION_COL ? 'left' : 'center',
        });
      });
      fitRowHeight(sheet, current, [
        { text: item.description, width: COLUMN_WIDTHS[DESCRIPTION_COL - 1] },
      ]);
    });
    return row + 2 + request.productItems.length;
  }

  // Campos 16 a 20: importe, impuestos, retenciones y total finales.
  private writeTotals(
    sheet: Worksheet,
    row: number,
    request: PurchaseRequestView,
  ): number {
    const totals: PurchaseOrderTotals = {
      subtotal: request.finalSubtotal,
      iva: request.finalIva,
      retentionIva: request.finalRetentionIva,
      retentionIsr: request.finalRetentionIsr,
      total: request.totalAmountFinal,
    };
    TOTAL_LINES.forEach(({ label, key }, index) => {
      const current = row + index;
      setCell(sheet, {
        row: current,
        col: DESCRIPTION_COL,
        value: label,
        bold: true,
        horizontal: 'right',
      });
      setCell(sheet, {
        row: current,
        col: LAST_COL,
        value: totals[key],
        money: true,
        bordered: true,
        bold: key === 'total',
      });
    });
    return row + TOTAL_LINES.length;
  }

  // Campo 21.
  private writeJustification(
    sheet: Worksheet,
    row: number,
    request: PurchaseRequestView,
  ): number {
    setCell(sheet, {
      row,
      col: 1,
      toCol: LAST_COL,
      value: 'JUSTIFICACIÓN:',
      bold: true,
      bordered: true,
    });
    setCell(sheet, {
      row: row + 1,
      col: 1,
      toCol: LAST_COL,
      value: request.justification,
      bordered: true,
      horizontal: 'left',
    });
    fitRowHeight(sheet, row + 1, [
      { text: request.justification, width: FULL_WIDTH },
    ]);
    return row + 2;
  }
}
