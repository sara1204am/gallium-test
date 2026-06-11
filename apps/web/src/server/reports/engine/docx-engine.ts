import type { CanvasElement, CanvasPage, CanvasState } from '@ga10/shared';
import { formatNumberValue, resolvePath, cellValueFor, resolveCellColor, resolveConditionalColors, resolveCellDecoration, computeColumnDomain, buildTableRowModel, aggregateRows, buildPivotModel } from '@ga10/shared';
import type { ColorRule, ConditionalFormat, ColumnDomain, AggFn } from '@ga10/shared';
import {
  AlignmentType,
  BorderStyle,
  Document,
  HeightRule,
  ImageRun,
  PageNumber,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';

export class UnsupportedElementError extends Error {
  constructor(public readonly elementType: string) {
    super(`Element type '${elementType}' is not supported in DOCX output`);
    this.name = 'UnsupportedElementError';
  }
}

type DocxChild = Paragraph | Table;

function resolveText(el: CanvasElement, data: Record<string, unknown[]>): string {
  if (el.binding) {
    const dsId = el.props['datasourceId'] as string | undefined;
    const firstRow = dsId ? (data[dsId]?.[0] as Record<string, unknown> | undefined) : undefined;
    const source = firstRow ?? {};
    const val = el.binding
      .split('.')
      .reduce<unknown>((obj, key) =>
        obj != null && typeof obj === 'object'
          ? (obj as Record<string, unknown>)[key]
          : undefined,
        source,
      );
    if (val != null) return String(val);
  }
  return String(el.props['text'] ?? el.props['content'] ?? '');
}

function toAlignment(align?: string): (typeof AlignmentType)[keyof typeof AlignmentType] {
  switch (align) {
    case 'center': return AlignmentType.CENTER;
    case 'right': return AlignmentType.RIGHT;
    case 'justify': return AlignmentType.JUSTIFIED;
    default: return AlignmentType.LEFT;
  }
}

async function fetchBuffer(url: string): Promise<Buffer> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`DOCX engine: failed to fetch image ${url} (${res.status})`);
  return Buffer.from(await res.arrayBuffer());
}

function hexColor(color?: string): string {
  return (color ?? '#000000').replace('#', '').toUpperCase();
}

async function renderElement(el: CanvasElement, data: Record<string, unknown[]>): Promise<DocxChild[]> {
  if (!el.visible) return [];

  switch (el.type) {
    case 'text': {
      const txt = resolveText(el, data);
      // Conditional color: first matching rule per target (text / background).
      const dsId = el.props['datasourceId'] as string | undefined;
      const source = (dsId ? (data[dsId]?.[0] as Record<string, unknown> | undefined) : undefined) ?? {};
      const condValue = el.binding ? resolvePath(el.binding, source) : txt;
      const cond = resolveConditionalColors(el.props['colorRules'] as ColorRule[] | undefined, condValue, source);
      const fill = cond.background ? hexColor(cond.background) : undefined;
      return [
        new Paragraph({
          alignment: toAlignment(el.style?.textAlign),
          ...(fill ? { shading: { fill, type: ShadingType.SOLID, color: fill } } : {}),
          children: [
            new TextRun({
              text: txt,
              bold: el.style?.fontWeight === 'bold',
              italics: el.style?.fontStyle === 'italic',
              size: el.style?.fontSize != null ? el.style.fontSize * 2 : undefined,
              color: hexColor(cond.textColor ?? el.style?.color),
            }),
          ],
        }),
      ];
    }

    case 'number': {
      const dsId = el.props['datasourceId'] as string | undefined;
      const source = (dsId ? (data[dsId]?.[0] as Record<string, unknown> | undefined) : undefined) ?? {};
      const raw = el.binding ? resolvePath(el.binding, source) : el.props['value'];
      const text = formatNumberValue(raw, {
        decimals: el.props['decimals'] as number | undefined,
        thousandsSeparator: el.props['thousandsSeparator'] as boolean | undefined,
        prefix: el.props['prefix'] as string | undefined,
        suffix: el.props['suffix'] as string | undefined,
        showSign: el.props['showSign'] as boolean | undefined,
      });
      if (!text) return [];
      // Conditional color: first matching rule per target (text / background).
      const cond = resolveConditionalColors(el.props['colorRules'] as ColorRule[] | undefined, raw, source);
      const fill = cond.background ? hexColor(cond.background) : undefined;
      return [
        new Paragraph({
          alignment: toAlignment(el.style?.textAlign),
          ...(fill ? { shading: { fill, type: ShadingType.SOLID, color: fill } } : {}),
          children: [
            new TextRun({
              text,
              bold: el.style?.fontWeight === 'bold',
              italics: el.style?.fontStyle === 'italic',
              size: el.style?.fontSize != null ? el.style.fontSize * 2 : undefined,
              color: hexColor(cond.textColor ?? el.style?.color),
            }),
          ],
        }),
      ];
    }

    case 'table': {
      const dsId = el.props['datasourceId'] as string | undefined;
      const rows = (dsId ? data[dsId] : undefined) as Record<string, unknown>[] | undefined
        ?? (el.props['rows'] as Record<string, unknown>[] | undefined)
        ?? [];
      // Columns can be string[] (legacy) or {field, header, color, colorRules…}[].
      type TC = { field: string; header?: string; visible?: boolean; format?: string; expression?: string; color?: string; backgroundColor?: string; colorRules?: ColorRule[]; backgroundRules?: ColorRule[]; conditionalFormat?: ConditionalFormat };
      const rawCols = (el.props['columns'] as (string | TC)[] | undefined) ?? [];
      const columns: TC[] = rawCols
        .map((c) => (typeof c === 'string' ? { field: c } : c))
        .filter((c) => c.visible !== false);
      if (columns.length === 0) return [];

      // Word has no native data-bars, so we apply only text color + background
      // (rule-based or color-scale solid). Data-bar columns show the value only.
      const domains: Record<string, ColumnDomain | null> = {};
      for (const c of columns) {
        if (c.conditionalFormat) domains[c.field] = computeColumnDomain(rows, c.field);
      }

      const showHeader = el.props['showHeader'] !== false;
      const headerRow = showHeader
        ? [new TableRow({
            children: columns.map((c) => new TableCell({
              shading: { fill: 'F1F5F9', type: ShadingType.SOLID, color: 'F1F5F9' },
              children: [new Paragraph({ children: [new TextRun({ text: c.header ?? c.field, bold: true })] })],
            })),
          })]
        : [];

      // ── Shared row model (#8): group headers + data + subtotals + grand total ──
      // DOCX previously had no grouping/totals; this brings it to parity with the
      // other three renderers (cells stay unformatted strings, as before).
      const exprByField: Record<string, string | undefined> = {};
      columns.forEach((c) => { exprByField[c.field] = c.expression; });
      const aggregations = columns
        .filter((c) => c.format === 'number' || c.format === 'currency')
        .map((c) => ({ field: c.field, fn: 'sum' as const }));
      const getVal = (r: Record<string, unknown>, f: string) => cellValueFor(r, f, exprByField[f]);
      const groupBy = el.props['groupBy'] as string | undefined;
      const effectiveGroupBy = groupBy && columns.some((c) => c.field === groupBy) ? groupBy : undefined;
      const model = buildTableRowModel(rows, {
        groupBy: effectiveGroupBy,
        aggregations,
        subtotals: Boolean(el.props['subtotals']) && !!effectiveGroupBy,
        grandTotal: Boolean(el.props['showTotals']),
        valueGetter: getVal,
      });

      const dataRowOf = (row: Record<string, unknown>) =>
        new TableRow({
          children: columns.map((c) => {
            const cellVal = cellValueFor(row, c.field, c.expression);
            const dec = resolveCellDecoration(c, cellVal, row, domains[c.field]);
            const fill = dec.background ? hexColor(dec.background) : undefined;
            return new TableCell({
              ...(fill ? { shading: { fill, type: ShadingType.SOLID, color: fill } } : {}),
              children: [
                new Paragraph({
                  children: [new TextRun({ text: String(cellVal ?? ''), color: dec.textColor ? hexColor(dec.textColor) : undefined })],
                }),
              ],
            });
          }),
        });

      const aggRowOf = (vals: Record<string, unknown>, kind: 'subtotal' | 'grand-total') =>
        new TableRow({
          children: columns.map((c, i) => {
            const v = vals[c.field];
            const text = v != null ? String(v) : i === 0 ? (kind === 'subtotal' ? 'Subtotal' : 'Total') : '';
            return new TableCell({
              shading: { fill: 'F1F5F9', type: ShadingType.SOLID, color: 'F1F5F9' },
              children: [new Paragraph({ children: [new TextRun({ text, bold: true })] })],
            });
          }),
        });

      const bodyRows: TableRow[] = [];
      for (const mr of model) {
        if (mr.kind === 'group-header') {
          bodyRows.push(new TableRow({
            children: [new TableCell({
              columnSpan: columns.length,
              shading: { fill: 'EEF2FF', type: ShadingType.SOLID, color: 'EEF2FF' },
              children: [new Paragraph({ children: [new TextRun({ text: String(mr.groupValue ?? ''), bold: true })] })],
            })],
          }));
        } else if (mr.kind === 'subtotal') {
          bodyRows.push(aggRowOf(mr.row, 'subtotal'));
        } else if (mr.kind === 'grand-total') {
          bodyRows.push(aggRowOf(mr.row, 'grand-total'));
        } else {
          bodyRows.push(dataRowOf(mr.row));
        }
      }

      return [
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [...headerRow, ...bodyRows],
        }),
      ];
    }

    case 'image': {
      const url = String(el.props['url'] ?? el.props['src'] ?? '');
      if (!url) return [];
      const imageBuffer = await fetchBuffer(url);
      const ext = url.split('.').pop()?.toLowerCase() ?? 'png';
      const imageType = ext === 'jpg' || ext === 'jpeg' ? 'jpg' : 'png';
      return [
        new Paragraph({
          children: [
            new ImageRun({
              data: imageBuffer,
              transformation: { width: el.w, height: el.h },
              type: imageType,
            }),
          ],
        }),
      ];
    }

    case 'page-number': {
      return [
        new Paragraph({
          alignment: toAlignment(el.style?.textAlign),
          children: [
            new TextRun({ children: [PageNumber.CURRENT] }),
            new TextRun(' / '),
            new TextRun({ children: [PageNumber.TOTAL_PAGES] }),
          ],
        }),
      ];
    }

    case 'shape': {
      const borderSize = el.style?.borderWidth ?? 0;
      const borderHex = hexColor(el.style?.borderColor);
      const fillHex = hexColor(el.style?.backgroundColor);
      return [
        new Table({
          width: { size: el.w, type: WidthType.DXA },
          rows: [
            new TableRow({
              height: { value: el.h, rule: HeightRule.EXACT },
              children: [
                new TableCell({
                  children: [new Paragraph('')],
                  shading: { fill: fillHex, type: ShadingType.SOLID, color: fillHex },
                  borders: borderSize > 0
                    ? {
                        top:    { style: BorderStyle.SINGLE, size: borderSize, color: borderHex },
                        bottom: { style: BorderStyle.SINGLE, size: borderSize, color: borderHex },
                        left:   { style: BorderStyle.SINGLE, size: borderSize, color: borderHex },
                        right:  { style: BorderStyle.SINGLE, size: borderSize, color: borderHex },
                      }
                    : undefined,
                }),
              ],
            }),
          ],
        }),
      ];
    }

    case 'conditional': {
      const children = (el.props['children'] as CanvasElement[] | undefined) ?? [];
      const rendered = await Promise.all(children.map((c) => renderElement(c, data)));
      return rendered.flat();
    }

    case 'pivot': {
      const dsId = el.props['datasourceId'] as string | undefined;
      const rows = (dsId ? data[dsId] : undefined) as Record<string, unknown>[] | undefined
        ?? (el.props['rows'] as Record<string, unknown>[] | undefined)
        ?? [];
      const rowField = String(el.props['rowField'] ?? '');
      const colField = String(el.props['colField'] ?? '');
      const valueField = String(el.props['valueField'] ?? '');
      if (!rowField || !colField || !valueField) return [];

      const agg = (el.props['agg'] as AggFn | undefined) ?? 'sum';
      const showRowTotals = el.props['rowTotals'] !== false;
      const showColTotals = el.props['colTotals'] !== false;
      const model = buildPivotModel(rows, { rowField, colField, valueField, agg, rowTotals: showRowTotals, colTotals: showColTotals });

      const txt = (v: number | null) => (v == null ? '' : String(v));
      const pcell = (text: string, opts: { bold?: boolean; fill?: string } = {}) =>
        new TableCell({
          ...(opts.fill ? { shading: { fill: opts.fill, type: ShadingType.SOLID, color: opts.fill } } : {}),
          children: [new Paragraph({ children: [new TextRun({ text, bold: opts.bold })] })],
        });

      const headerCells = [
        pcell(rowField, { bold: true, fill: 'F1F5F9' }),
        ...model.colKeys.map((ck) => pcell(ck, { bold: true, fill: 'F1F5F9' })),
        ...(showRowTotals ? [pcell('Total', { bold: true, fill: 'F1F5F9' })] : []),
      ];
      const bodyRows = model.rowKeys.map((rk, ri) =>
        new TableRow({
          children: [
            pcell(rk, { bold: true, fill: 'F9FAFB' }),
            ...model.cells[ri]!.map((v) => pcell(txt(v))),
            ...(showRowTotals && model.rowTotals ? [pcell(txt(model.rowTotals[ri]!), { bold: true })] : []),
          ],
        }),
      );
      const totalRows: TableRow[] = [];
      if (showColTotals && model.colTotals && model.rowKeys.length > 0) {
        totalRows.push(new TableRow({
          children: [
            pcell('Total', { bold: true, fill: 'F1F5F9' }),
            ...model.colTotals.map((v) => pcell(txt(v), { bold: true, fill: 'F1F5F9' })),
            ...(showRowTotals ? [pcell(txt(model.grandTotal), { bold: true, fill: 'F1F5F9' })] : []),
          ],
        }));
      }

      return [
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [new TableRow({ children: headerCells }), ...bodyRows, ...totalRows],
        }),
      ];
    }

    case 'chart':
    case 'qr':
    case 'barcode':
    case 'signature':
    case 'signature-field': // signature fields are PDF-only; DOCX can't carry the field
      throw new UnsupportedElementError(el.type);

    default: {
      const _exhaustive: never = el.type;
      throw new UnsupportedElementError(_exhaustive);
    }
  }
}

async function renderPage(page: CanvasPage, data: Record<string, unknown[]>): Promise<DocxChild[]> {
  const results = await Promise.all(page.elements.map((el) => renderElement(el, data)));
  return results.flat();
}

export async function generateDocx(
  canvas: CanvasState,
  resolvedData: Record<string, unknown[]> = {},
): Promise<Buffer> {
  const sections = await Promise.all(
    canvas.pages.map(async (page) => ({
      properties: {
        page: {
          size: { orientation: page.orientation as 'portrait' | 'landscape' },
          margin: {
            top: page.margins.top,
            right: page.margins.right,
            bottom: page.margins.bottom,
            left: page.margins.left,
          },
        },
      },
      children: await renderPage(page, resolvedData),
    })),
  );

  const doc = new Document({ sections });
  return Packer.toBuffer(doc);
}
