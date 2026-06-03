import type {
  CanvasElement,
  CanvasPage,
  CanvasState,
  ElementStyle,
  PageOrientation,
  PageSize,
  RecognizedBlock,
  RecognizedSpec,
} from '@ga10/shared';

// Portrait point dimensions per page size (1pt = 1/72in). Landscape swaps them.
const PAGE_PT: Record<PageSize, { width: number; height: number }> = {
  A4: { width: 595, height: 842 },
  A3: { width: 842, height: 1191 },
  A5: { width: 420, height: 595 },
  Letter: { width: 612, height: 792 },
  Legal: { width: 612, height: 1008 },
};

const DEFAULT_MARGINS = { top: 36, right: 36, bottom: 36, left: 36 };

export function pageDimensions(size: PageSize, orientation: PageOrientation): { width: number; height: number } {
  const base = PAGE_PT[size];
  return orientation === 'landscape' ? { width: base.height, height: base.width } : base;
}

function mapStyle(style: RecognizedBlock['style']): ElementStyle | undefined {
  if (!style) return undefined;
  const out: ElementStyle = {};
  if (style.color) out.color = style.color;
  if (style.fontSize) out.fontSize = style.fontSize;
  if (style.fontWeight) out.fontWeight = style.fontWeight;
  if (style.align) out.textAlign = style.align;
  return Object.keys(out).length > 0 ? out : undefined;
}

function blockToElement(block: RecognizedBlock, id: string, dims: { width: number; height: number }): CanvasElement {
  const props: Record<string, unknown> =
    block.type === 'text' ? { content: block.text ?? '' } : block.type === 'table' ? { columns: [] } : {};

  const el: CanvasElement = {
    id,
    type: block.type,
    x: Math.round(block.bbox.x * dims.width),
    y: Math.round(block.bbox.y * dims.height),
    w: Math.round(block.bbox.w * dims.width),
    h: Math.round(block.bbox.h * dims.height),
    locked: false,
    visible: true,
    props,
  };
  if (block.binding) el.binding = block.binding;
  const style = mapStyle(block.style);
  if (style) el.style = style;
  return el;
}

/**
 * Deterministically convert a RecognizedSpec into an editable CanvasState,
 * preserving the source document's spatial layout (normalized bbox -> points).
 * Geometry is rounded to integer points; the optional overlap pass is added in
 * Task 3.
 */
export function buildCanvasFromRecognition(spec: RecognizedSpec): CanvasState {
  const pages: CanvasPage[] = spec.pages.map((page, i) => {
    const dims = pageDimensions(page.size, page.orientation);
    return {
      id: `page-${i + 1}`,
      size: page.size,
      orientation: page.orientation,
      margins: { ...DEFAULT_MARGINS },
      elements: page.blocks.map((b, j) => blockToElement(b, `el-p${i + 1}-${j + 1}`, dims)),
    };
  });

  return {
    schemaVersion: 1,
    pages,
    selectedPageId: pages[0]?.id ?? null,
    selectedElementIds: [],
    theme: { primaryColor: spec.palette.primary, fontFamily: spec.fontFamily },
  };
}
