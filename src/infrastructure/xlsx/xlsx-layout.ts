import ExcelJS from 'exceljs';
import { toInstitutionDateOnly } from '../../business/dates';
import type { PurchaseOrderTotals } from '../../business/purchase-order.model';

// Piezas comunes de los formatos oficiales que se descargan en Excel.
// Los formatos salen sin logos, títulos ni firmas: se dejan bloques marcados
// para que Recursos Materiales los pegue, así un cambio de logo o de firmante
// no requiere tocar el sistema.

export const XLSX_MIME_TYPE =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export const HEADER_PLACEHOLDER_TEXT =
  'Pegar aquí el encabezado institucional (logos y títulos)';
export const SIGNATURES_PLACEHOLDER_TEXT = 'Pegar aquí las firmas';

// Renglones de totales de la orden de compra y del cuadro comparativo.
export const TOTAL_LINES: { label: string; key: keyof PurchaseOrderTotals }[] =
  [
    { label: 'IMPORTE', key: 'subtotal' },
    { label: 'IVA', key: 'iva' },
    { label: 'RET IVA', key: 'retentionIva' },
    { label: 'RET ISR', key: 'retentionIsr' },
    { label: 'TOTAL', key: 'total' },
  ];

// Al menos 2 decimales y hasta 4 solo cuando el importe los trae.
const MONEY_FORMAT = '"$"#,##0.00##';
const PLACEHOLDER_ROWS = 5;
const FONT: Partial<ExcelJS.Font> = { name: 'Arial', size: 9 };
const HEADER_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FFD9D9D9' },
};
const PLACEHOLDER_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FFF2F2F2' },
};
const PLACEHOLDER_FONT_COLOR = 'FF7F7F7F';
const LINE_HEIGHT = 12;
const MAX_ROW_HEIGHT = 409;

function border(style: ExcelJS.BorderStyle): Partial<ExcelJS.Borders> {
  return {
    top: { style },
    left: { style },
    bottom: { style },
    right: { style },
  };
}

export interface CellOptions {
  row: number;
  col: number;
  // Última fila y columna si la celda va combinada.
  toRow?: number;
  toCol?: number;
  value: ExcelJS.CellValue;
  bold?: boolean;
  italic?: boolean;
  money?: boolean;
  header?: boolean;
  bordered?: boolean;
  // Solo línea inferior, para los espacios donde se escribe en el formato.
  underlined?: boolean;
  horizontal?: ExcelJS.Alignment['horizontal'];
  vertical?: ExcelJS.Alignment['vertical'];
}

export function createSheet(
  title: string,
  columnWidths: number[],
  orientation: ExcelJS.PageSetup['orientation'] = 'landscape',
): { workbook: ExcelJS.Workbook; sheet: ExcelJS.Worksheet } {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet(title, {
    pageSetup: {
      orientation,
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      horizontalCentered: true,
      margins: {
        left: 0.4,
        right: 0.4,
        top: 0.4,
        bottom: 0.4,
        header: 0.2,
        footer: 0.2,
      },
    },
  });
  sheet.columns = columnWidths.map((width) => ({
    width,
    style: { font: FONT },
  }));
  return { workbook, sheet };
}

export function setCell(sheet: ExcelJS.Worksheet, options: CellOptions): void {
  const toRow = options.toRow ?? options.row;
  const toCol = options.toCol ?? options.col;
  if (toRow !== options.row || toCol !== options.col) {
    sheet.mergeCells(options.row, options.col, toRow, toCol);
  }

  const cell = sheet.getCell(options.row, options.col);
  cell.value = options.value;
  cell.font = {
    ...FONT,
    bold: options.bold || options.header,
    italic: options.italic,
  };
  cell.alignment = {
    vertical: options.vertical ?? 'middle',
    horizontal: options.header ? 'center' : options.horizontal,
    wrapText: true,
  };
  if (options.money) cell.numFmt = MONEY_FORMAT;

  // En celdas combinadas, el borde y el fondo se aplican a cada celda del rango.
  for (let r = options.row; r <= toRow; r++) {
    for (let c = options.col; c <= toCol; c++) {
      const target = sheet.getCell(r, c);
      if (options.bordered || options.header) target.border = border('thin');
      if (options.underlined) target.border = { bottom: { style: 'thin' } };
      if (options.header) target.fill = HEADER_FILL;
    }
  }
}

// Recuadro alrededor de un rango, sin tocar los bordes interiores.
export function outlineRange(
  sheet: ExcelJS.Worksheet,
  range: { row: number; col: number; toRow: number; toCol: number },
): void {
  const line: Partial<ExcelJS.Border> = { style: 'thin' };
  for (let r = range.row; r <= range.toRow; r++) {
    for (let c = range.col; c <= range.toCol; c++) {
      const cell = sheet.getCell(r, c);
      cell.border = {
        ...cell.border,
        ...(r === range.row && { top: line }),
        ...(r === range.toRow && { bottom: line }),
        ...(c === range.col && { left: line }),
        ...(c === range.toCol && { right: line }),
      };
    }
  }
}

// Texto con partes en negritas, con la fuente del formato.
export function richText(
  parts: { text: string; bold?: boolean }[],
): ExcelJS.CellRichTextValue {
  return {
    richText: parts.map(({ text, bold }) => ({
      text,
      font: { ...FONT, bold },
    })),
  };
}

// Texto con la etiqueta en negritas, por ejemplo "FECHA: 17/07/2026".
export function labeled(
  label: string,
  value: string,
): ExcelJS.CellRichTextValue {
  return richText([{ text: `${label} `, bold: true }, { text: value }]);
}

// Texto plano de una celda, para estimar el alto de su fila.
export function plainText(value: string | ExcelJS.CellRichTextValue): string {
  return typeof value === 'string'
    ? value
    : value.richText.map((part) => part.text).join('');
}

// Bloque vacío y marcado para pegar el encabezado o las firmas.
// Devuelve la primera fila libre después del bloque.
export function addPlaceholder(
  sheet: ExcelJS.Worksheet,
  startRow: number,
  text: string,
): number {
  const endRow = startRow + PLACEHOLDER_ROWS - 1;
  const lastCol = sheet.columns.length;
  sheet.mergeCells(startRow, 1, endRow, lastCol);

  const cell = sheet.getCell(startRow, 1);
  cell.value = text;
  cell.font = {
    ...FONT,
    italic: true,
    color: { argb: PLACEHOLDER_FONT_COLOR },
  };
  cell.alignment = { vertical: 'middle', horizontal: 'center' };
  for (let r = startRow; r <= endRow; r++) {
    for (let c = 1; c <= lastCol; c++) {
      const target = sheet.getCell(r, c);
      target.border = border('dashed');
      target.fill = PLACEHOLDER_FILL;
    }
  }
  return endRow + 1;
}

// Excel no ajusta solo el alto de las filas con texto largo: se estima cuántas
// líneas ocupa cada texto según el ancho de su columna, cortando por palabras.
// Ancho aproximado de cada carácter en Arial 9, medido en unidades de ancho
// de columna de Excel. Las mayúsculas ocupan más que una unidad.
const NARROW_CHARS = /[ .,:;'|!iljtfrI()[\]-]/;
const WIDE_CHARS = /[MWmw@%]/;
const CELL_PADDING = 1;

// Agrupa acentos combinados y emojis compuestos (sin depender de Intl.Segmenter en target ES2021).
const GRAPHEME_PATTERN =
  /(?:\p{Regional_Indicator}{2})|(?:\p{Extended_Pictographic}\p{Emoji_Modifier}?\uFE0F?(?:\u200D\p{Extended_Pictographic}\p{Emoji_Modifier}?\uFE0F?)*)|(?:\P{M}\uFE0F?\p{M}*)|\p{M}+/gu;
const EMOJI_CHAR = /\p{Extended_Pictographic}|\p{Regional_Indicator}/u;

function charWidth(char: string): number {
  if (EMOJI_CHAR.test(char)) return 1.8;
  if (NARROW_CHARS.test(char)) return 0.5;
  if (WIDE_CHARS.test(char)) return 1.4;
  if (char !== char.toLowerCase()) return 1.1;
  if (/\d/.test(char)) return 0.95;
  return 0.9;
}

function textWidth(text: string): number {
  let total = 0;
  for (const [grapheme] of text.matchAll(GRAPHEME_PATTERN)) {
    total += charWidth(grapheme);
  }
  return total;
}

function countLines(text: string, width: number): number {
  const capacity = Math.max(1, width - CELL_PADDING);
  const space = charWidth(' ');
  return text.split('\n').reduce((total, paragraph) => {
    let lines = 1;
    let used = 0;
    for (const word of paragraph.split(' ')) {
      const wordWidth = textWidth(word);
      const needed = used === 0 ? wordWidth : used + space + wordWidth;
      if (needed <= capacity) {
        used = needed;
        continue;
      }
      // La palabra pasa a otra línea; si es muy larga, ocupa varias.
      if (used > 0) lines++;
      lines += Math.max(0, Math.ceil(wordWidth / capacity) - 1);
      used = wordWidth % capacity || capacity;
    }
    return total + lines;
  }, 0);
}

export function sumWidths(widths: number[]): number {
  return widths.reduce((sum, width) => sum + width, 0);
}

export function fitRowHeight(
  sheet: ExcelJS.Worksheet,
  row: number,
  texts: { text: string; width: number }[],
): void {
  const lines = Math.max(
    1,
    ...texts.map(({ text, width }) => countLines(text, width)),
  );
  sheet.getRow(row).height = Math.min(MAX_ROW_HEIGHT, lines * LINE_HEIGHT + 4);
}

// 'YYYY-MM-DD' → 'DD/MM/YYYY'. Sin fecha devuelve texto vacío.
export function formatDate(isoDate: string | null): string {
  if (!isoDate) return '';
  const [year, month, day] = isoDate.slice(0, 10).split('-');
  return `${day}/${month}/${year}`;
}

// Fecha guardada por el sistema → 'DD/MM/YYYY', en la zona de la institución.
export function formatDateValue(date: Date): string {
  return formatDate(toInstitutionDateOnly(date));
}

export async function toBuffer(workbook: ExcelJS.Workbook): Promise<Buffer> {
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

export function attachmentDisposition(filename: string): string {
  return `attachment; filename="${filename}"`;
}
