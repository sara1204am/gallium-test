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
  // Shape fill + border (rectangles, bands, divider lines). The shape renderer
  // reads backgroundColor/borderColor/borderWidth off the element style.
  if (style.backgroundColor) out.backgroundColor = style.backgroundColor;
  if (style.borderColor) out.borderColor = style.borderColor;
  if (style.borderWidth != null) out.borderWidth = style.borderWidth;
  return Object.keys(out).length > 0 ? out : undefined;
}

function blockToElement(block: RecognizedBlock, id: string, dims: { width: number; height: number }): CanvasElement {
  const props: Record<string, unknown> =
    block.type === 'text'
      ? { content: block.text ?? '' }
      : block.type === 'table'
        ? { columns: [] }
        : block.type === 'shape'
          ? { shape: block.shape ?? 'rectangle', ...(block.rotation != null ? { rotation: block.rotation } : {}) }
          : {};

  const el: CanvasElement = {
    id,
    type: block.type,
    x: Math.round(block.bbox.x * dims.width),
    y: Math.round(block.bbox.y * dims.height),
    w: Math.max(1, Math.round(block.bbox.w * dims.width)),
    h: Math.max(1, Math.round(block.bbox.h * dims.height)),
    locked: false,
    visible: true,
    props,
  };
  if (block.binding) el.binding = block.binding;
  const style = mapStyle(block.style);
  if (style) el.style = style;
  return el;
}

function clampToPage(el: CanvasElement, dims: { width: number; height: number }): void {
  el.w = Math.min(el.w, dims.width);
  el.h = Math.min(el.h, dims.height);
  el.x = Math.max(0, Math.min(el.x, dims.width - el.w));
  el.y = Math.max(0, Math.min(el.y, dims.height - el.h));
}

function overlaps(a: CanvasElement, b: CanvasElement): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

// Reading-order overlap resolution: each element that intersects an already
// placed one is pushed straight down to just below the lowest intersecting box.
function resolveOverlaps(elements: CanvasElement[], dims: { width: number; height: number }): void {
  const placed: CanvasElement[] = [];
  for (const el of elements) {
    let moved = true;
    while (moved) {
      moved = false;
      for (const p of placed) {
        if (overlaps(el, p)) {
          el.y = p.y + p.h;
          moved = true;
        }
      }
    }
    clampToPage(el, dims);
    placed.push(el);
  }
}

/**
 * Deterministically convert a RecognizedSpec into an editable CanvasState,
 * preserving the source document's spatial layout (normalized bbox -> points).
 * Geometry is rounded to integer points. Overlapping elements are pushed down
 * in reading order and all elements are clamped to page bounds.
 */
export function buildCanvasFromRecognition(spec: RecognizedSpec): CanvasState {
  const pages: CanvasPage[] = spec.pages.map((page, i) => {
    const dims = pageDimensions(page.size, page.orientation);
    const elements = page.blocks.map((b, j) => blockToElement(b, `el-p${i + 1}-${j + 1}`, dims));
    // Shrink oversized elements to fit the page BEFORE overlap resolution; the
    // resolver clamps again after each downward push.
    for (const el of elements) clampToPage(el, dims);
    resolveOverlaps(elements, dims);
    return {
      id: `page-${i + 1}`,
      size: page.size,
      orientation: page.orientation,
      margins: { ...DEFAULT_MARGINS },
      elements,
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
