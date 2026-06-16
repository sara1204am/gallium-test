// Worker-local DOCX renderer for the backend report engine.
//
// The web app has its own DOCX engine at
// apps/web/src/server/reports/engine/docx-engine.ts, but the worker MUST NOT
// import from apps/web/src (monorepo app boundary). This module reimplements the
// same semantics using the `docx` package + the real `@ga10/shared` CanvasState
// types, and — unlike the web engine — renders ALL pages and never throws on the
// non-text element types (it degrades to a visible placeholder so there are no
// silent gaps).
//
// Element coverage:
//   text, table, image, page-number, shape, conditional → full
//   chart, qr, barcode, signature                      → placeholder note
//     (these are richly handled by the PDF/HTML path; DOCX parity is deferred)

import type { CanvasElement, CanvasPage, CanvasState } from '@ga10/shared';
import { formatNumberValue, cellValueFor, resolveCellColor, resolveConditionalColors, resolveCellDecoration, computeColumnDomain } from '@ga10/shared';
import type { ColorRule, ConditionalFormat, ColumnDomain } from '@ga10/shared';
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

type DocxChild = Paragraph | Table;
type AlignmentValue = (typeof AlignmentType)[keyof typeof AlignmentType];

function resolvePath(path: string, source: Record<string, unknown>): unknown {
  return path
    .split('.')
    .reduce<unknown>(
      (obj, key) =>
        obj != null && typeof obj === 'object' ? (obj as Record<string, unknown>)[key] : undefined,
      source,
    );
}

function interpolate(template: string, source: Record<string, unknown>): string {
  return template.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_m, token: string) => {
    const val = resolvePath(token, source);
    return val != null ? String(val) : '';
  });
}

function firstRow(
  dsId: string | undefined,
  data: Record<string, unknown[]>,
): Record<string, unknown> {
  return (dsId ? (data[dsId]?.[0] as Record<string, unknown> | undefined) : undefined) ?? {};
}

function resolveText(el: CanvasElement, data: Record<string, unknown[]>): string {
  const dsId = el.props['datasourceId'] as string | undefined;
  const source = firstRow(dsId, data);
  if (el.binding) {
    const val = resolvePath(el.binding, source);
    if (val != null) return String(val);
  }
  return interpolate(String(el.props['text'] ?? el.props['content'] ?? ''), source);
}

function toAlignment(align?: string): AlignmentValue {
  switch (align) {
    case 'center':
      return AlignmentType.CENTER;
    case 'right':
      return AlignmentType.RIGHT;
    case 'justify':
      return AlignmentType.JUSTIFIED;
    default:
      return AlignmentType.LEFT;
  }
}

function hexColor(color?: string): string {
  return (color ?? '#000000').replace('#', '').toUpperCase();
}

async function fetchImageBuffer(url: string): Promise<Buffer> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`DOCX renderer: failed to fetch image ${url} (${res.status})`);
  return Buffer.from(await res.arrayBuffer());
}

function placeholder(label: string): DocxChild[] {
  return [
    new Paragraph({
      children: [new TextRun({ text: label, italics: true, color: '6B7280' })],
    }),
  ];
}

type TableColumn = { field: string; header?: string; visible?: boolean; format?: string; expression?: string; color?: string; backgroundColor?: string; colorRules?: ColorRule[]; backgroundRules?: ColorRule[]; conditionalFormat?: ConditionalFormat };

async function renderElement(
  el: CanvasElement,
  data: Record<string, unknown[]>,
): Promise<DocxChild[]> {
  if (!el.visible) return [];

  switch (el.type) {
    case 'text': {
      const txt = resolveText(el, data);
      // Conditional color: first matching rule per target (text / background).
      const source = firstRow(el.props['datasourceId'] as string | undefined, data);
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
      const rows =
        ((dsId ? data[dsId] : undefined) as Record<string, unknown>[] | undefined) ??
        (el.props['rows'] as Record<string, unknown>[] | undefined) ??
        [];
      const rawCols = (el.props['columns'] as (string | TableColumn)[] | undefined) ?? [];
      const columns: TableColumn[] = rawCols
        .map((c) => (typeof c === 'string' ? { field: c } : c))
        .filter((c) => c.visible !== false);
      if (columns.length === 0) return [];

      const showHeader = el.props['showHeader'] !== false;
      const headerRow = showHeader
        ? [
            new TableRow({
              children: columns.map(
                (c) =>
                  new TableCell({
                    shading: { fill: 'F1F5F9', type: ShadingType.SOLID, color: 'F1F5F9' },
                    children: [
                      new Paragraph({
                        children: [new TextRun({ text: c.header ?? c.field, bold: true })],
                      }),
                    ],
                  }),
              ),
            }),
          ]
        : [];

      // Word has no native data-bars: apply text color + background (rules /
      // color-scale solid) only; data-bar columns show the value with no fill.
      const domains: Record<string, ColumnDomain | null> = {};
      for (const c of columns) {
        if (c.conditionalFormat) domains[c.field] = computeColumnDomain(rows, c.field);
      }

      const dataRows = rows.map(
        (row) =>
          new TableRow({
            children: columns.map((c) => {
              const cellVal = cellValueFor(row, c.field, c.expression);
              const dec = resolveCellDecoration(c, cellVal, row, domains[c.field]);
              const fill = dec.background ? hexColor(dec.background) : undefined;
              return new TableCell({
                ...(fill ? { shading: { fill, type: ShadingType.SOLID, color: fill } } : {}),
                children: [
                  new Paragraph({
                    children: [
                      new TextRun({
                        text: String(cellVal ?? ''),
                        color: dec.textColor ? hexColor(dec.textColor) : undefined,
                      }),
                    ],
                  }),
                ],
              });
            }),
          }),
      );

      return [
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [...headerRow, ...dataRows],
        }),
      ];
    }

    case 'image': {
      const url = String(el.props['url'] ?? el.props['src'] ?? '');
      if (!url) return [];
      const imageBuffer = await fetchImageBuffer(url);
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

    case 'page-number':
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
                  borders:
                    borderSize > 0
                      ? {
                          top: { style: BorderStyle.SINGLE, size: borderSize, color: borderHex },
                          bottom: { style: BorderStyle.SINGLE, size: borderSize, color: borderHex },
                          left: { style: BorderStyle.SINGLE, size: borderSize, color: borderHex },
                          right: { style: BorderStyle.SINGLE, size: borderSize, color: borderHex },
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
      // Render children unconditionally (parity with the web DOCX engine, which
      // also does not gate conditional children). The HTML/PDF path applies the
      // real conditionalExpr.
      const children = (el.props['children'] as CanvasElement[] | undefined) ?? [];
      const rendered = await Promise.all(children.map((c) => renderElement(c, data)));
      return rendered.flat();
    }

    case 'pivot':
      return placeholder('[Tabla dinamica — disponible en PDF]');
    case 'chart':
      return placeholder('[Grafico — disponible en PDF]');
    case 'qr':
      return placeholder('[Codigo QR — disponible en PDF]');
    case 'barcode':
      return placeholder('[Codigo de barras — disponible en PDF]');
    case 'signature':
      return placeholder('[Firma digital — disponible en PDF]');
    case 'signature-field':
      return placeholder('[Campo de firma — disponible en PDF]');

    default: {
      const _exhaustive: never = el.type;
      return placeholder(`[${String(_exhaustive)}]`);
    }
  }
}

async function renderPage(page: CanvasPage, data: Record<string, unknown[]>): Promise<DocxChild[]> {
  const results = await Promise.all(page.elements.map((el) => renderElement(el, data)));
  return results.flat();
}

/**
 * Render a full multi-page canvas to a DOCX buffer. Every page becomes its own
 * docx section so all pages are covered (no single-page truncation).
 */
export async function renderCanvasDocx(
  canvas: CanvasState,
  resolvedData: Record<string, unknown[]> = {},
): Promise<Buffer> {
  const sections = await Promise.all(
    (canvas.pages ?? []).map(async (page) => ({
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
