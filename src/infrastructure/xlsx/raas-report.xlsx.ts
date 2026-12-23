import { Injectable } from '@nestjs/common';
import ExcelJS from 'exceljs';
import { TAX_ADDRESS_KEYS } from '../../business/provider.model';
import {
  RAAS_ENTRY_FIELDS,
  type RaasEntryFieldType,
  type RaasEntryValue,
} from '../../business/raas-entry';
import type { RaasReport, RaasReportRow } from '../../business/raas-report';
import type { ReportPeriod } from '../../business/report-period';
import { outlineRange, toBuffer } from './xlsx-layout';

// Hoja trimestral del RAAS de Recursos Materiales, idéntica al archivo que
// llevan a mano: 81 columnas (A a CC), encabezado de 3 renglones con sus
// colores, combinaciones y anchos. Las columnas que no salen del sistema
// llevan lo que Recursos Materiales capturó (raas_entries).

const DEFAULT_SHEET_NAME = 'RAAS';
// Hoja por trimestre, como en el RAAS (enero-marzo, abril-junio, ...).
const QUARTER_SHEET_NAMES = ['ENE-MAR', 'ABR-JUN', 'JUL-SEPT', 'OCT-DIC'];
const MONTHS_PER_QUARTER = 3;

const LAST_COLUMN = 'CC';
const HEADER_ROWS = 3;
const FIRST_DATA_ROW = HEADER_ROWS + 1;
const HEADER_ROW_HEIGHTS = [12.75, 12.75, 91.5];

const DATA_FONT: Partial<ExcelJS.Font> = { name: 'Calibri', size: 11 };
// Los datos van arriba en su celda; el texto se ajusta para que un concepto largo se vea completo.
const DATA_ALIGNMENT: Partial<ExcelJS.Alignment> = {
  vertical: 'top',
  wrapText: true,
};
const HEADER_FONT: Partial<ExcelJS.Font> = {
  name: 'Arial Narrow',
  size: 10,
  bold: true,
};

const PEACH = 'FFFBE4D5';
const BLUE = 'FFD9E2F3';
const LIGHT_BLUE = 'FFDEEAF6';

const DATE_FORMAT = 'd/m/yyyy';
// Al menos 2 decimales y hasta 4 solo cuando el importe los trae.
const MONEY_FORMAT =
  '_-"$"* #,##0.00##_-;\\-"$"* #,##0.00##_-;_-"$"* "-"??_-;_-@';
const TEXT_FORMAT = '@';
const PERCENTAGE_FORMAT = '0.00';

const DEFAULT_COLUMN_WIDTH = 13;
const COLUMN_WIDTHS: Record<string, number> = {
  A: 46.71,
  B: 11.43,
  F: 10,
  G: 10.86,
  H: 8,
  I: 16.86,
  J: 20.43,
  K: 12.71,
  O: 7.29,
  P: 11.43,
  Q: 27.43,
  R: 21,
  T: 13.43,
  U: 10.43,
  V: 12.71,
  W: 22.71,
  X: 15.14,
  Y: 16.14,
  Z: 14.43,
  AA: 11.43,
  AG: 15.29,
  AH: 14,
  AI: 11.43,
  AJ: 27.43,
  AK: 16.14,
  AL: 11.43,
  AS: 14.14,
  AT: 12.71,
  AV: 16.43,
  AW: 12.71,
  AZ: 11.43,
  BF: 13.71,
  BG: 11.43,
  BH: 13.14,
  BI: 11.43,
  BL: 10.29,
  BO: 14.14,
  BQ: 10.71,
};

// Tipo de dato de una columna: da su formato en el Excel y en la vista previa.
export type RaasColumnFormat = 'text' | 'date' | 'money' | 'percentage';

const NUMBER_FORMATS: Record<RaasColumnFormat, string> = {
  text: TEXT_FORMAT,
  date: DATE_FORMAT,
  money: MONEY_FORMAT,
  percentage: PERCENTAGE_FORMAT,
};

// Las columnas que captura Recursos Materiales toman el formato de su tipo.
const ENTRY_FORMATS: Record<RaasEntryFieldType, RaasColumnFormat> = {
  text: 'text',
  date: 'date',
  money: 'money',
  percentage: 'percentage',
  paymentMethod: 'text',
  check: 'text',
};

// Casilla marcada en Comprometido, Devengado y Pagado; sin marcar queda en blanco.
const CHECK_MARK = '√';

// Formato de las columnas que llena el sistema y de las que se capturan.
const COLUMN_FORMATS: Record<string, RaasColumnFormat> = {
  P: 'date',
  AM: 'date',
  Z: 'money',
  AC: 'money',
  AF: 'money',
  AS: 'money',
  AT: 'money',
  AU: 'money',
  AV: 'money',
  AW: 'money',
  AX: 'money',
  BE: 'money',
  BF: 'money',
  T: 'text',
  U: 'text',
  ...Object.fromEntries(
    RAAS_ENTRY_FIELDS.map((field) => [field.column, ENTRY_FORMATS[field.type]]),
  ),
};

// Investigación de mercado: nombre, RFC y monto de cada proveedor (1 a 3).
const MARKET_STUDY_COLUMNS = [
  ['X', 'Y', 'Z'],
  ['AA', 'AB', 'AC'],
  ['AD', 'AE', 'AF'],
];
// Domicilio fiscal, en el orden de TAX_ADDRESS_KEYS.
const TAX_ADDRESS_COLUMNS = [
  'BQ',
  'BR',
  'BS',
  'BT',
  'BU',
  'BV',
  'BW',
  'BX',
  'BY',
  'BZ',
  'CA',
  'CB',
  'CC',
];

interface HeaderBlock {
  range: string;
  text?: string | number;
  // Celda donde va el texto; por omisión, la primera del rango.
  at?: string;
  fill?: string;
  merge?: boolean;
  // Borde en cada celda del rango en lugar de solo el contorno.
  grid?: boolean;
  rotate?: boolean;
  horizontal?: ExcelJS.Alignment['horizontal'] | null;
  wrap?: boolean;
}

// Encabezado tal como está en el RAAS, con sus textos originales.
const HEADER_BLOCKS: HeaderBlock[] = [
  { range: 'A1:A3', text: 'ESTATUS', fill: PEACH, grid: true, wrap: false },
  { range: 'B1:H1', text: 'CLAVE PRESUPUESTAL', fill: BLUE, merge: true },
  { range: 'B2:B3', text: 'AÑO', fill: BLUE, rotate: true },
  { range: 'C2:C3', text: 'MES', fill: PEACH, rotate: true },
  { range: 'D2:D3', text: 'RM (RAMO)', fill: BLUE, rotate: true },
  {
    range: 'E2:E3',
    text: 'UP (UNIDAD PRESIUPUESTAL)',
    fill: BLUE,
    rotate: true,
  },
  { range: 'F2:F3', text: 'RUBRO', fill: BLUE, rotate: true },
  {
    range: 'G2:G3',
    text: 'OGASTO (OBJETO DEL GASTO)',
    fill: BLUE,
    rotate: true,
  },
  { range: 'H2:H3', text: 'PROY (PROYECTO)', fill: BLUE, rotate: true },
  {
    range: 'I1:I3',
    text: 'NÚMERO DE OFICIO DE AUTORIZACIÓN DE RECURSOS ',
    fill: BLUE,
    grid: true,
  },
  { range: 'J1:J3', text: 'NÚMERO CONTRATO ', fill: BLUE, grid: true },
  { range: 'K1:K3', text: 'FECHA', fill: BLUE, grid: true },
  { range: 'L1:L3', text: 'INICIO DE VIGENCIA', at: 'L3', fill: PEACH },
  {
    range: 'M1:M3',
    text: 'TERMINO DE VIGENCIA',
    at: 'M3',
    fill: PEACH,
    horizontal: 'right',
  },
  {
    range: 'N1:N3',
    text: 'REPRESENTANTE LEGAL ',
    at: 'N3',
    fill: PEACH,
    horizontal: 'right',
  },
  { range: 'O1:O3', text: 'FOLIO', fill: PEACH },
  { range: 'P1:P3', text: 'FECHA', fill: PEACH, grid: true },
  { range: 'Q1:Q3', text: 'NOMBRE DEL SOLICITANTE', fill: PEACH },
  { range: 'R1:R3', text: 'ÁREA SOLICITANTE', fill: PEACH },
  { range: 'S1:S3', text: 'UNIDAD ADMVA.', fill: PEACH },
  { range: 'T1:T3', text: 'COMPONENTE (PROYECTO)', fill: PEACH },
  { range: 'U1:U3', text: 'ACTIVIDAD', fill: PEACH },
  { range: 'V1:V3', text: 'PARTIDA', fill: PEACH },
  { range: 'W1:W3', text: 'PRESUPUESTO', fill: PEACH },
  {
    range: 'X1:AF1',
    text: 'INVESTIGACIÓN DE MERCADO',
    fill: BLUE,
    merge: true,
    horizontal: 'left',
  },
  { range: 'X2:Z2', text: 1, fill: BLUE, merge: true, horizontal: 'left' },
  { range: 'AA2:AC2', text: 2, fill: BLUE, merge: true },
  { range: 'AD2:AF2', text: 3, fill: BLUE, merge: true },
  { range: 'X3', text: 'NOMBRE DEL PROVEEDOR', fill: BLUE },
  { range: 'Y3', text: 'RFC DEL PROVEEDOR', fill: BLUE, wrap: false },
  { range: 'Z3', text: 'MONTO ', fill: BLUE },
  { range: 'AA3', text: 'NOMBRE DEL PROVEEDOR', fill: BLUE },
  { range: 'AB3', text: 'RFC DEL PROVEEDOR', fill: BLUE },
  { range: 'AC3', text: 'MONTO ', fill: BLUE },
  { range: 'AD3', text: 'NOMBRE DEL PROVEEDOR', fill: BLUE },
  { range: 'AE3', text: 'RFC DEL PROVEEDOR', fill: BLUE },
  { range: 'AF3', text: 'MONTO ', fill: BLUE },
  { range: 'AG1:BC1', text: 'DATOS ', fill: BLUE, merge: true },
  {
    range: 'AG2:AG3',
    text:
      'MODALIDAD DE PROCEDIMIENTO O ADJUDICACIÓN.\nLICITACIÓN PÚBLICA INTERNACIONAL (LPI) \n' +
      'LICITACIÓN PÚBLICA NACIONAL (LPN)\nLICITACIÓN PÚBLICA ESTATAL (LPE)\n' +
      ' INVITACIÓN A CUANDO MENOS TRES PERSONAS (ICTP)\nADJUDICACIÓN DIRECTA (AD)\n' +
      'ADJUDICACIÓN DIRECTA POR EXCEPCIÓN (ADE) ',
    fill: BLUE,
    grid: true,
  },
  {
    range: 'AH2:AH3',
    text: 'NÚMERO DE LICITACIÓN PÚBLICA, INVITACIÓN O ADJUDICACIÓN DIRECTA ',
    fill: BLUE,
    grid: true,
  },
  { range: 'AI2:AI3', text: 'CONCEPTO DEL CONTRATO', fill: BLUE, grid: true },
  {
    range: 'AJ2:AJ3',
    text: 'NOMBRE O RAZÓN SOCIAL DEL PROVEEDOR CONTRATADO',
    fill: BLUE,
    grid: true,
    horizontal: null,
  },
  {
    range: 'AK2:AK3',
    text: 'RFC PROVEEDOR CONTRATADO',
    fill: BLUE,
    grid: true,
    horizontal: 'left',
  },
  { range: 'AL2:AL3', text: 'METODO DE pago', at: 'AL3', fill: PEACH },
  { range: 'AM2:AM3', text: 'Fecha de entrega', fill: PEACH },
  { range: 'AN2:AN3', text: 'CORREO ELECTRÓNICO', at: 'AN3', fill: PEACH },
  { range: 'AO2:AO3', text: 'FECHA FACTURA', fill: PEACH },
  { range: 'AP2:AP3', text: 'FOLIO FACTURA', fill: PEACH },
  { range: 'AQ2:AQ3', text: 'NÚMERO FACTURA', fill: PEACH },
  { range: 'AR2:AR3', text: 'FOLIO FISCAL', fill: PEACH, horizontal: null },
  { range: 'AS2:AS3', text: 'MONTO DEL CONTRATO', fill: BLUE, grid: true },
  { range: 'AT2:AT3', text: 'FEDERAL', fill: PEACH },
  { range: 'AU2:AU3', text: 'FISCAL', fill: PEACH },
  { range: 'AV2:AV3', text: 'INGRESOS PROPIOS', fill: PEACH },
  { range: 'AW2:AW3', text: ' RETENCIÓN DE ISR', fill: PEACH },
  { range: 'AX2:AX3', text: 'MONTO A PAGAR', at: 'AX3', fill: PEACH },
  { range: 'AY2:AY3', text: 'FECHA DE ENTREGA A RF', fill: PEACH },
  { range: 'AZ2:AZ3', text: 'FECHA DE CONTRATO ', fill: BLUE, grid: true },
  { range: 'BA2:BA3', text: 'FECHA DE VENCIMIENTO DEL CONTRATO', fill: BLUE },
  { range: 'BB2:BB3', text: 'FECHA DE ENTREGA DE BIEN O SERVICIO', fill: BLUE },
  { range: 'BC2:BC3', text: 'MONTO DE ANTICIPO ', fill: BLUE },
  { range: 'BD1:BG1', text: 'PAGO ', fill: LIGHT_BLUE, merge: true },
  { range: 'BD2:BD3', text: 'POLIZA', fill: BLUE },
  { range: 'BE2:BE3', text: 'SUBTOTAL', fill: BLUE },
  { range: 'BF2:BF3', text: 'MONTO ', fill: BLUE },
  { range: 'BG2:BG3', text: 'FECHA ', fill: BLUE },
  { range: 'BH1:BH3', text: 'CUENTA BANCARIA', at: 'BH3', fill: BLUE },
  { range: 'BI1:BJ2', text: 'PENALIZACIÓN ', fill: BLUE, merge: true },
  { range: 'BI3', text: '%', fill: BLUE },
  { range: 'BJ3', text: '$', fill: BLUE },
  { range: 'BK1:BM2', text: 'IMPORTE DE GARANTÍAS  ', fill: BLUE, merge: true },
  { range: 'BK3', text: 'ANTICIPO (A)', fill: BLUE },
  { range: 'BL3', text: 'VICIOS OCULTOS', fill: BLUE },
  { range: 'BM3', text: 'CUMPLIMIENTO CONTRATO (CC)', fill: BLUE },
  { range: 'BN3', text: 'COMPROMETIDO', wrap: false },
  { range: 'BO3', text: 'DEVENGADO', wrap: false },
  { range: 'BP3', text: 'PAGADO', wrap: false },
  { range: 'BQ2:BQ3', text: 'DOMICILIO FISCAL CALLE, AV. ETC', fill: PEACH },
  {
    range: 'BR2:BR3',
    text: 'DOMICILIO FISCAL NOMBRE CALLE, AVENIDA, ETC',
    fill: PEACH,
  },
  {
    range: 'BS2:BS3',
    text: 'DOMICILIO FISCAL NUMERO',
    fill: PEACH,
    merge: true,
  },
  {
    range: 'BT2:BT3',
    text: 'DOMICILIO FISCAL NUMERO INTERIOR',
    fill: PEACH,
    merge: true,
  },
  {
    range: 'BU2:BU3',
    text: 'DOMICILIO FISCAL NOMBRE COLONIA, FRACCIONAMIENTO',
    fill: PEACH,
    merge: true,
  },
  {
    range: 'BV2:BV3',
    text: 'DOMICILIO FISCAL NOMBRE COLONIA, FRACCIONAMIENTO',
    fill: PEACH,
    merge: true,
  },
  {
    range: 'BW2:BW3',
    text: 'DOMICILIO FISCAL NOMBRE CLAVE LOCALIDAD',
    fill: PEACH,
    merge: true,
  },
  {
    range: 'BX2:BX3',
    text: 'DOMICILIO FISCAL NOMBRE LOCALIDAD',
    fill: PEACH,
    merge: true,
  },
  {
    range: 'BY2:BY3',
    text: 'DOMICILIO FISCAL  CLAVE DEL MUNICIPIO',
    fill: PEACH,
    merge: true,
  },
  {
    range: 'BZ2:BZ3',
    text: 'DOMICILIO FISCAL NOMBRE MUNICIPIO',
    fill: PEACH,
    merge: true,
  },
  {
    range: 'CA2:CA3',
    text: 'DOMICILIO FISCAL  CLAVE DE LA ENTIDAD FEDERATIVA',
    fill: PEACH,
    merge: true,
  },
  {
    range: 'CB2:CB3',
    text: 'DOMICILIO FISCAL NOMBRE DE LA ENTIDAD FEDERATIVA ',
    fill: PEACH,
    merge: true,
  },
  {
    range: 'CC2:CC3',
    text: 'DOMICILIO FISCAL NOMBRE CODIGO POSTAL',
    fill: PEACH,
    merge: true,
  },
];

const CELL_ADDRESS = /^([A-Z]+)(\d+)$/;
const ALPHABET_SIZE = 26;
const FIRST_LETTER_CODE = 'A'.charCodeAt(0);
// Los colores van como ARGB ('FFFBE4D5'); la vista previa los usa sin el alfa.
const ARGB_ALPHA_LENGTH = 2;

type RaasCellValue = string | number | null;

// Encabezado de la vista previa: cada bloque con su posición (desde 1) y tamaño.
export interface RaasHeaderCellPreview {
  row: number;
  column: number;
  rowSpan: number;
  colSpan: number;
  text: string | number | null;
  fill: string | null;
  vertical: boolean;
}

// La hoja como datos, para mostrarla igual que el Excel antes de descargarlo.
export interface RaasSheetPreview {
  sheetName: string;
  headerRows: number;
  columns: { letter: string; width: number; format: RaasColumnFormat | null }[];
  header: RaasHeaderCellPreview[];
  // Una lista por solicitud, con un valor por columna; fechas 'YYYY-MM-DD'.
  rows: RaasCellValue[][];
}

// 'A' → 1, 'AA' → 27.
function columnNumber(letters: string): number {
  let total = 0;
  for (let index = 0; index < letters.length; index++) {
    total =
      total * ALPHABET_SIZE + letters.charCodeAt(index) - FIRST_LETTER_CODE + 1;
  }
  return total;
}

// 1 → 'A', 27 → 'AA'.
function columnLetter(column: number): string {
  let letters = '';
  for (
    let rest = column;
    rest > 0;
    rest = Math.floor((rest - 1) / ALPHABET_SIZE)
  ) {
    letters =
      String.fromCharCode(FIRST_LETTER_CODE + ((rest - 1) % ALPHABET_SIZE)) +
      letters;
  }
  return letters;
}

const COLUMN_LETTERS = Array.from(
  { length: columnNumber(LAST_COLUMN) },
  (_, index) => columnLetter(index + 1),
);

function columnWidth(letter: string): number {
  return COLUMN_WIDTHS[letter] ?? DEFAULT_COLUMN_WIDTH;
}

function parseCellAddress(address: string): { row: number; column: number } {
  const [, letters, row] = CELL_ADDRESS.exec(address) ?? [];
  return { row: Number(row), column: columnNumber(letters) };
}

function headerCellPreview(block: HeaderBlock): RaasHeaderCellPreview {
  const [first, last = first] = block.range.split(':');
  const start = parseCellAddress(first);
  const end = parseCellAddress(last);
  return {
    row: start.row,
    column: start.column,
    rowSpan: end.row - start.row + 1,
    colSpan: end.column - start.column + 1,
    text: block.text ?? null,
    fill: block.fill ? `#${block.fill.slice(ARGB_ALPHA_LENGTH)}` : null,
    vertical: block.rotate ?? false,
  };
}

// 'YYYY-MM-DD' como fecha de Excel (sin hora ni zona).
function toExcelDate(isoDate: string | null): Date | null {
  if (!isoDate) return null;
  const [year, month, day] = isoDate.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

function lastDayOfMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** Nombre de la hoja: el trimestre si el periodo es uno exacto, si no 'RAAS'. */
function raasSheetName(period: ReportPeriod): string {
  const [startYear, startMonth, startDay] = period.startDate
    .split('-')
    .map(Number);
  const [endYear, endMonth, endDay] = period.endDate.split('-').map(Number);
  const quarter = (startMonth - 1) / MONTHS_PER_QUARTER;
  const isExactQuarter =
    Number.isInteger(quarter) &&
    startDay === 1 &&
    endYear === startYear &&
    endMonth === startMonth + MONTHS_PER_QUARTER - 1 &&
    endDay === lastDayOfMonth(endYear, endMonth);

  return isExactQuarter ? QUARTER_SHEET_NAMES[quarter] : DEFAULT_SHEET_NAME;
}

// Una casilla marcada lleva la palomita; sin marcar, la celda queda en blanco.
function entryCellValue(value: RaasEntryValue): RaasCellValue {
  if (typeof value === 'boolean') {
    return value ? CHECK_MARK : null;
  }
  return value;
}

// Valor de cada columna (por letra) de una solicitud; las fechas como 'YYYY-MM-DD'.
// Lo usan el Excel y la vista previa, así los dos muestran lo mismo.
function raasRowValues(row: RaasReportRow): Record<string, RaasCellValue> {
  const provider = row.contractedProvider;
  const values: Record<string, RaasCellValue> = {
    A: row.concept,
    B: row.year,
    C: row.month,
    O: row.folio,
    P: row.requestDate,
    Q: row.requesterName,
    R: row.department,
    S: row.administrativeUnit,
    T: row.component,
    U: row.activity,
    V: row.budgetItems,
    W: row.fundingSources,
    AG: row.modality,
    AH: row.folio,
    AI: row.concept,
    AJ: provider?.name ?? null,
    AK: provider?.rfc ?? null,
    AM: row.deliveryDate,
    AN: provider?.email ?? null,
    AS: row.contractAmount,
    AT: row.federal,
    AU: row.fiscal,
    AV: row.ownIncome,
    AW: row.retentionIsr,
    AX: row.contractAmount,
    // Pago: subtotal y monto (total final) del proveedor adjudicado.
    BE: row.paymentSubtotal,
    BF: row.contractAmount,
  };

  row.marketStudy.forEach((quote, index) => {
    const [nameColumn, rfcColumn, totalColumn] = MARKET_STUDY_COLUMNS[index];
    values[nameColumn] = quote.name;
    values[rfcColumn] = quote.rfc;
    values[totalColumn] = quote.total;
  });

  TAX_ADDRESS_KEYS.forEach((key, index) => {
    values[TAX_ADDRESS_COLUMNS[index]] = provider?.taxAddress?.[key] ?? null;
  });

  RAAS_ENTRY_FIELDS.forEach((field) => {
    values[field.column] = entryCellValue(row.entry[field.key]);
  });

  return values;
}

@Injectable()
export class RaasReportXlsx {
  async build(report: RaasReport): Promise<Buffer> {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet(raasSheetName(report));

    this.setupColumns(sheet);
    this.writeHeader(sheet);
    report.rows.forEach((row, index) =>
      this.writeRow(sheet, FIRST_DATA_ROW + index, row),
    );
    sheet.autoFilter = `A${HEADER_ROWS}:${LAST_COLUMN}${HEADER_ROWS + report.rows.length}`;

    return await toBuffer(workbook);
  }

  /** La misma hoja como datos, para la vista previa antes de descargar. */
  preview(report: RaasReport): RaasSheetPreview {
    return {
      sheetName: raasSheetName(report),
      headerRows: HEADER_ROWS,
      columns: COLUMN_LETTERS.map((letter) => ({
        letter,
        width: columnWidth(letter),
        format: COLUMN_FORMATS[letter] ?? null,
      })),
      header: HEADER_BLOCKS.map(headerCellPreview),
      rows: report.rows.map((row) => {
        const values = raasRowValues(row);
        return COLUMN_LETTERS.map((letter) => values[letter] ?? null);
      }),
    };
  }

  private setupColumns(sheet: ExcelJS.Worksheet): void {
    COLUMN_LETTERS.forEach((letter) => {
      const column = sheet.getColumn(letter);
      const format = COLUMN_FORMATS[letter];
      column.width = columnWidth(letter);
      column.font = DATA_FONT;
      column.alignment = DATA_ALIGNMENT;
      if (format) column.numFmt = NUMBER_FORMATS[format];
    });
  }

  private writeHeader(sheet: ExcelJS.Worksheet): void {
    HEADER_ROW_HEIGHTS.forEach((height, index) => {
      sheet.getRow(index + 1).height = height;
    });
    HEADER_BLOCKS.forEach((block) => this.writeHeaderBlock(sheet, block));
  }

  private writeHeaderBlock(sheet: ExcelJS.Worksheet, block: HeaderBlock): void {
    const [first, last = first] = block.range.split(':');
    const start = sheet.getCell(first);
    const end = sheet.getCell(last);
    const range = {
      row: Number(start.row),
      col: Number(start.col),
      toRow: Number(end.row),
      toCol: Number(end.col),
    };

    if (block.merge) sheet.mergeCells(block.range);

    for (let r = range.row; r <= range.toRow; r++) {
      for (let c = range.col; c <= range.toCol; c++) {
        const cell = sheet.getCell(r, c);
        cell.font = HEADER_FONT;
        cell.alignment = {
          horizontal:
            block.horizontal === null
              ? undefined
              : (block.horizontal ?? 'center'),
          vertical: 'middle',
          wrapText: block.wrap ?? true,
          textRotation: block.rotate ? 90 : undefined,
        };
        if (block.fill) {
          cell.fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: block.fill },
          };
        }
        if (block.grid)
          outlineRange(sheet, { row: r, col: c, toRow: r, toCol: c });
      }
    }
    if (block.fill && !block.grid) outlineRange(sheet, range);

    sheet.getCell(block.at ?? first).value = block.text ?? null;
  }

  private writeRow(
    sheet: ExcelJS.Worksheet,
    rowNumber: number,
    row: RaasReportRow,
  ): void {
    for (const [column, value] of Object.entries(raasRowValues(row))) {
      sheet.getCell(`${column}${rowNumber}`).value =
        COLUMN_FORMATS[column] === 'date'
          ? toExcelDate(value as string | null)
          : value;
    }
  }
}
