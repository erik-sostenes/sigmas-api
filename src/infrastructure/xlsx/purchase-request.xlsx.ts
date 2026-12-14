import { Injectable } from '@nestjs/common';
import type { Worksheet } from 'exceljs';
import type { PurchaseOrderTotals } from '../../business/purchase-order.model';
import type {
  PurchaseRequestUserView,
  PurchaseRequestView,
} from '../../business/purchase-request.ports';
import {
  buildRequestHeader,
  type RequestHeaderRef,
} from '../../business/request-header';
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

// Firmantes que el sistema conoce; los demás nombres se escriben en el Excel.
type KnownSigner = 'requester' | 'leader';

// Campos 22 a 27: quién firma cada recuadro y su cargo, en dos filas de tres.
const SIGNATURE_ROWS: {
  title: string;
  position: string;
  signer?: KnownSigner;
}[][] = [
  [
    { title: 'SOLICITA', position: '', signer: 'requester' },
    { title: 'LÍDER DE LA ACTIVIDAD', position: '', signer: 'leader' },
    {
      title: 'SUFICIENCIA PRESUPUESTAL',
      position: 'DIRECTOR(A) DE PLANEACIÓN Y VINCULACIÓN',
    },
  ],
  [
    {
      title: 'REVISA',
      position: 'SUBDIRECTOR(A) DE SERVICIOS ADMINISTRATIVOS',
    },
    { title: 'AUTORIZA', position: 'DIRECTOR GENERAL' },
    { title: 'REVISA REQUISITOS FISCALES', position: 'RECURSOS FINANCIEROS' },
  ],
];
const SIGNATURE_COLUMNS = [
  { col: 1, toCol: 3 },
  { col: 4, toCol: 5 },
  { col: 6, toCol: 8 },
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
    this.writeSignatures(sheet, row, request);

    return await toBuffer(workbook);
  }

  // Campos 1 y 2.
  private writeFolio(
    sheet: Worksheet,
    row: number,
    request: PurchaseRequestView,
  ): number {
    const values = [
      ['FOLIO', request.folio],
      ['FECHA', formatDateValue(request.createdAt)],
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
      const value = (
        ref ? ref.name : request.requester.department.name
      ).toLocaleUpperCase('es-MX');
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
    const rows = Math.max(MIN_LINE_ROWS, request.productItems.length);
    for (let index = 0; index < rows; index++) {
      const current = row + 2 + index;
      const item = request.productItems[index];
      const cells: CellOptions[] = [
        { row: current, col: 1, value: item?.budgetItem.code ?? '' },
        { row: current, col: 2, value: item?.quantity ?? '' },
        { row: current, col: 3, value: item?.measurementUnit.name ?? '' },
        {
          row: current,
          ...DESCRIPTION,
          value: item?.description ?? '',
          horizontal: 'left',
        },
        {
          row: current,
          col: AMOUNT_COL,
          value: item?.finalAmount ?? '',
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
    request: PurchaseRequestView,
  ): number {
    const totals: PurchaseOrderTotals = {
      subtotal: request.finalSubtotal,
      iva: request.finalIva,
      retentionIva: request.finalRetentionIva,
      retentionIsr: request.finalRetentionIsr,
      total: request.totalAmountFinal,
    };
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
    });
    setCell(sheet, {
      row: row + 1,
      col: 1,
      toCol: LAST_COL,
      value: request.justification,
      horizontal: 'left',
    });
    fitRowHeight(sheet, row + 1, [
      { text: request.justification, width: sumWidths(COLUMN_WIDTHS) },
    ]);
    outlineRange(sheet, { row, col: 1, toRow: row + 1, toCol: LAST_COL });
    return row + 2;
  }

  // Campos 22 a 27: recuadros para firmar a mano. Se precargan el solicitante y
  // el líder; con varias filas, el líder de la primera (sección 16, punto 4).
  private writeSignatures(
    sheet: Worksheet,
    row: number,
    request: PurchaseRequestView,
  ): number {
    const [firstRow] = request.components;
    const names: Record<KnownSigner, string> = {
      requester: personName(request.requester),
      leader: firstRow ? personName(firstRow.leader) : '',
    };
    let current = row;
    for (const signatures of SIGNATURE_ROWS) {
      const lineRow = current + 1 + SIGNATURE_BOX_ROWS;
      const lastRow = lineRow + 1;
      signatures.forEach(({ title, position, signer }, index) => {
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
          value: signer ? names[signer] : '',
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

function personName(user: PurchaseRequestUserView): string {
  return [user.title, user.firstName, user.lastName].filter(Boolean).join(' ');
}
