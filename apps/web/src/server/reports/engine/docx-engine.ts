import type { CanvasElement, CanvasPage, CanvasState } from '@ga10/shared';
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
      return [
        new Paragraph({
          alignment: toAlignment(el.style?.textAlign),
          children: [
            new TextRun({
              text: resolveText(el, data),
              bold: el.style?.fontWeight === 'bold',
              italics: el.style?.fontStyle === 'italic',
              size: el.style?.fontSize != null ? el.style.fontSize * 2 : undefined,
              color: hexColor(el.style?.color),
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
      const columns = (el.props['columns'] as string[] | undefined) ?? [];
      return [
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: rows.map(
            (row) =>
              new TableRow({
                children: columns.map(
                  (col) =>
                    new TableCell({
                      children: [
                        new Paragraph({
                          children: [new TextRun({ text: String(row[col] ?? '') })],
                        }),
                      ],
                    }),
                ),
              }),
          ),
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

    case 'chart':
    case 'qr':
    case 'barcode':
    case 'signature':
    case 'docuseal-signature': // DocuSeal signing is PDF-only; DOCX can't carry the field
    case 'subreport':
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
