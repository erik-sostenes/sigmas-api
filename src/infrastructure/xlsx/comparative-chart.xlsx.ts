import { Injectable } from '@nestjs/common';
import type { Worksheet } from 'exceljs';
import type {
  ComparativeChartColumnView,
  ComparativeChartDetailView,
} from '../../business/comparative-chart.ports';
import {
  CHART_MAX_PROVIDERS,
  EVALUATION_CRITERIA,
  EVALUATION_CRITERION_LABELS,
} from '../../business/comparative-chart.model';
import {
  buildRequestHeader,
  type RequestHeaderRef,
} from '../../business/request-header';
import {
  HEADER_PLACEHOLDER_TEXT,
  SIGNATURES_PLACEHOLDER_TEXT,
  addPlaceholder,
  createSheet,
  fitRowHeight,
  formatDate,
  labeled,
  setCell,
  sumWidths,
  toBuffer,
  TOTAL_LINES,
} from './xlsx-layout';

// Formato oficial del Cuadro Comparativo, campos 1 a 20 (sección 10.4).
// Columnas: A No. artículo, B Partida COG, C Unidades, D Descripción y,
// desde E, dos columnas por proveedor (costo unitario y costo total).
const COLUMN_WIDTHS = [10, 10, 12, 40, 12, 20, 12, 20, 12, 20];
const DESCRIPTION_COL = 4;
const FIRST_PROVIDER_COL = 5;
const LAST_COL = COLUMN_WIDTHS.length;

function providerCol(index: number): number {
  return FIRST_PROVIDER_COL + index * 2;
}

function width(col: number): number {
  return COLUMN_WIDTHS[col - 1];
}

function spanWidth(fromCol: number, toCol: number): number {
  return sumWidths(COLUMN_WIDTHS.slice(fromCol - 1, toCol));
}

// Lugar de proveedor en el formato; null si el cuadro tiene menos de 3.
type ChartSlot = ComparativeChartColumnView | null;

// El formato siempre lleva los 3 lugares con sus encabezados y líneas; los
// que no tienen proveedor quedan en blanco (CC-11).
function chartSlots(columns: ComparativeChartColumnView[]): ChartSlot[] {
  return Array.from(
    { length: CHART_MAX_PROVIDERS },
    (_, index) =>
      columns.find((column) => column.position === index + 1) ?? null,
  );
}

function describe(ref: RequestHeaderRef): string {
  return ref.code === ref.name ? ref.name : `${ref.code} · ${ref.name}`;
}

@Injectable()
export class ComparativeChartXlsx {
  async build(chart: ComparativeChartDetailView): Promise<Buffer> {
    const { workbook, sheet } = createSheet(
      'Cuadro comparativo',
      COLUMN_WIDTHS,
    );
    const columns = chartSlots(chart.columns);

    let row = addPlaceholder(sheet, 1, HEADER_PLACEHOLDER_TEXT) + 1;
    row = this.writeRequestData(sheet, row, chart) + 1;
    row = this.writeQuotes(sheet, row, chart, columns) + 1;
    row = this.writeEvaluations(sheet, row, chart, columns) + 1;
    row = this.writeAward(sheet, row, chart, columns) + 1;
    addPlaceholder(sheet, row, SIGNATURES_PLACEHOLDER_TEXT);

    return await toBuffer(workbook);
  }

  // Campos 1 a 6: folio, fecha, área, componente, actividad y fuente.
  private writeRequestData(
    sheet: Worksheet,
    row: number,
    chart: ComparativeChartDetailView,
  ): number {
    const header = buildRequestHeader(chart.request.components);
    const folioText = labeled('NO. SOLICITUD:', chart.request.folio);
    const componentText = labeled('COMPONENTE:', describe(header.component));
    const fundingSourceText = labeled(
      'FUENTE DE FINANCIAMIENTO:',
      describe(header.fundingSource),
    );
    const dateText = labeled('FECHA:', formatDate(chart.chartDate));
    setCell(sheet, {
      row,
      col: 1,
      toCol: 3,
      value: folioText,
    });
    setCell(sheet, {
      row,
      col: DESCRIPTION_COL,
      value: componentText,
    });
    setCell(sheet, {
      row,
      col: 5,
      toCol: 8,
      value: fundingSourceText,
    });
    setCell(sheet, {
      row,
      col: 9,
      toCol: LAST_COL,
      value: dateText,
    });
    const plainText = (cell: ReturnType<typeof labeled>) =>
      cell.richText.map((part) => part.text).join('');
    fitRowHeight(sheet, row, [
      { text: plainText(folioText), width: spanWidth(1, 3) },
      { text: plainText(componentText), width: width(DESCRIPTION_COL) },
      { text: plainText(fundingSourceText), width: spanWidth(5, 8) },
      { text: plainText(dateText), width: spanWidth(9, LAST_COL) },
    ]);

    const areaText = labeled('ÁREA:', chart.request.requester.department.name);
    const activityText = labeled('ACTIVIDAD:', describe(header.activity));
    setCell(sheet, {
      row: row + 1,
      col: 1,
      toCol: 3,
      value: areaText,
    });
    setCell(sheet, {
      row: row + 1,
      col: DESCRIPTION_COL,
      value: activityText,
    });
    fitRowHeight(sheet, row + 1, [
      { text: plainText(areaText), width: spanWidth(1, 3) },
      { text: plainText(activityText), width: width(DESCRIPTION_COL) },
    ]);
    return row + 2;
  }

  // Campos 7 a 17: productos, cotizaciones y totales por proveedor.
  private writeQuotes(
    sheet: Worksheet,
    row: number,
    chart: ComparativeChartDetailView,
    columns: ChartSlot[],
  ): number {
    const headerEnd = row + 2;
    [
      'NO. ARTÍCULO',
      'PARTIDA COG',
      'UNIDADES',
      'DESCRIPCIÓN DEL ARTÍCULO',
    ].forEach((title, index) => {
      setCell(sheet, {
        row,
        col: index + 1,
        toRow: headerEnd,
        value: title,
        header: true,
      });
    });
    setCell(sheet, {
      row,
      col: FIRST_PROVIDER_COL,
      toCol: LAST_COL,
      value: 'NOMBRE DE LOS PROVEEDORES',
      header: true,
    });
    columns.forEach((column, index) => {
      const col = providerCol(index);
      setCell(sheet, {
        row: row + 1,
        col,
        toCol: col + 1,
        value: column?.provider.name ?? null,
        header: true,
      });
      setCell(sheet, {
        row: headerEnd,
        col,
        value: 'COSTO UNITARIO',
        header: true,
      });
      setCell(sheet, {
        row: headerEnd,
        col: col + 1,
        value: 'COSTO TOTAL',
        header: true,
      });
    });

    let current = headerEnd + 1;
    for (const item of chart.request.productItems) {
      setCell(sheet, {
        row: current,
        col: 1,
        value: item.quantity,
        bordered: true,
        horizontal: 'center',
      });
      setCell(sheet, {
        row: current,
        col: 2,
        value: item.budgetItem.code,
        bordered: true,
        horizontal: 'center',
      });
      setCell(sheet, {
        row: current,
        col: 3,
        value: item.measurementUnit.name,
        bordered: true,
        horizontal: 'center',
      });
      setCell(sheet, {
        row: current,
        col: DESCRIPTION_COL,
        value: item.description,
        bordered: true,
      });
      columns.forEach((column, index) => {
        const col = providerCol(index);
        if (!column) {
          setCell(sheet, { row: current, col, value: null, bordered: true });
          setCell(sheet, {
            row: current,
            col: col + 1,
            value: null,
            bordered: true,
          });
          return;
        }
        const quote = column.items.find((q) => q.productItemId === item.id);
        if (!quote || quote.unitCost === null) {
          setCell(sheet, {
            row: current,
            col,
            value: '—',
            bordered: true,
            horizontal: 'center',
          });
          setCell(sheet, {
            row: current,
            col: col + 1,
            value: 'No cotiza',
            bordered: true,
            horizontal: 'center',
          });
          return;
        }
        setCell(sheet, {
          row: current,
          col,
          value: quote.unitCost,
          money: true,
          bordered: true,
        });
        setCell(sheet, {
          row: current,
          col: col + 1,
          value: quote.totalCost,
          money: true,
          bordered: true,
        });
      });
      fitRowHeight(sheet, current, [
        { text: item.description, width: width(DESCRIPTION_COL) },
      ]);
      current++;
    }

    for (const line of TOTAL_LINES) {
      columns.forEach((column, index) => {
        const col = providerCol(index);
        setCell(sheet, { row: current, col, value: line.label, bold: true });
        setCell(sheet, {
          row: current,
          col: col + 1,
          value: column ? column[line.key] : null,
          money: true,
          bordered: true,
          bold: line.key === 'total',
        });
      });
      current++;
    }
    return current;
  }

  // Campo 18: los 5 criterios con su puntaje y observación por proveedor.
  private writeEvaluations(
    sheet: Worksheet,
    row: number,
    chart: ComparativeChartDetailView,
    columns: ChartSlot[],
  ): number {
    setCell(sheet, {
      row,
      col: DESCRIPTION_COL,
      value: 'OBSERVACIONES (CRITERIOS 0 A 9)',
      header: true,
    });
    columns.forEach((column, index) => {
      const col = providerCol(index);
      setCell(sheet, {
        row,
        col,
        toCol: col + 1,
        value: column?.provider.name ?? null,
        header: true,
      });
    });

    let current = row + 1;
    for (const criterion of EVALUATION_CRITERIA) {
      setCell(sheet, {
        row: current,
        col: DESCRIPTION_COL,
        value: EVALUATION_CRITERION_LABELS[criterion],
        bordered: true,
      });
      const observations: { text: string; width: number }[] = [];
      columns.forEach((column, index) => {
        const col = providerCol(index);
        const evaluation = column?.evaluations.find(
          (e) => e.criterion === criterion,
        );
        setCell(sheet, {
          row: current,
          col,
          value: evaluation?.score ?? null,
          bordered: true,
          horizontal: 'center',
        });
        setCell(sheet, {
          row: current,
          col: col + 1,
          value: evaluation?.observation ?? '',
          bordered: true,
        });
        observations.push({
          text: evaluation?.observation ?? '',
          width: width(col + 1),
        });
      });
      fitRowHeight(sheet, current, observations);
      current++;
    }

    setCell(sheet, {
      row: current,
      col: DESCRIPTION_COL,
      value: 'PUNTAJE TOTAL',
      bold: true,
      bordered: true,
    });
    columns.forEach((column, index) => {
      const col = providerCol(index);
      setCell(sheet, {
        row: current,
        col,
        toCol: col + 1,
        value: column?.totalScore ?? null,
        bold: true,
        bordered: true,
        horizontal: 'center',
      });
    });
    current++;
    setCell(sheet, {
      row: current,
      col: DESCRIPTION_COL,
      value: 'PUNTAJE MÁS ALTO',
      bold: true,
      bordered: true,
    });
    setCell(sheet, {
      row: current,
      col: FIRST_PROVIDER_COL,
      toCol: FIRST_PROVIDER_COL + 1,
      value: chart.highestScore,
      bold: true,
      bordered: true,
      horizontal: 'center',
    });
    return current + 1;
  }

  // Campos 19 y 20: proveedor adjudicado, justificación y fecha de entrega.
  private writeAward(
    sheet: Worksheet,
    row: number,
    chart: ComparativeChartDetailView,
    columns: ChartSlot[],
  ): number {
    const awarded = columns.find(
      (column) => column?.provider.id === chart.awardedProviderId,
    );
    const lines: { label: string; value: string }[] = [
      { label: 'PROVEEDOR ADJUDICADO', value: awarded?.provider.name ?? '' },
      ...(chart.awardedJustification
        ? [{ label: 'JUSTIFICACIÓN', value: chart.awardedJustification }]
        : []),
      { label: 'FECHA DE ENTREGA', value: formatDate(chart.deliveryDate) },
    ];

    let current = row;
    for (const line of lines) {
      setCell(sheet, {
        row: current,
        col: 1,
        toCol: 3,
        value: line.label,
        bold: true,
        horizontal: 'right',
      });
      setCell(sheet, {
        row: current,
        col: DESCRIPTION_COL,
        toCol: LAST_COL,
        value: line.value,
        bordered: true,
      });
      fitRowHeight(sheet, current, [
        {
          text: line.value,
          width: sumWidths(COLUMN_WIDTHS.slice(DESCRIPTION_COL - 1)),
        },
      ]);
      current++;
    }
    return current;
  }
}
