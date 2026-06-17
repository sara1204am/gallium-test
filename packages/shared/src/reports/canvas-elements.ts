// Helpers for locating the interactive native signature field in a canvas.
//
// Shared single source of truth for three callers that must agree:
//   - the designer reducer (enforces "only one per template"),
//   - the template save path (derives requiresInteractiveSignature from presence),
//   - the worker (translates the field's position into a signature field area).

import type { CanvasElement, CanvasPage, CanvasState, PageSize } from '../types/reports';

const SIGNATURE_FIELD: CanvasElement['type'] = 'signature-field';

// Portrait page dimensions in points, used as the px size of the rendered page
// container (see backend-html-renderer's `.report-page`). Landscape swaps them.
// Single source of truth: the HTML renderer imports this so element coordinates
// and signature field areas share the exact same page box.
export const PAGE_SIZES_PT: Record<PageSize, [number, number]> = {
  A3: [841.89, 1190.55],
  A4: [595.28, 841.89],
  A5: [419.53, 595.28],
  Letter: [612, 792],
  Legal: [612, 1008],
};

/** The rendered page box (width × height) in the same px units element
 *  coordinates use, accounting for orientation. */
export function canvasPageSizePx(page: CanvasPage): { width: number; height: number } {
  const [pw, ph] = PAGE_SIZES_PT[page.size] ?? PAGE_SIZES_PT.A4;
  return page.orientation === 'landscape' ? { width: ph, height: pw } : { width: pw, height: ph };
}

/** Flatten a list of elements, descending into group containers (props.isGroup). */
function flatten(elements: CanvasElement[]): CanvasElement[] {
  return elements.flatMap((el) => {
    if (el.props?.['isGroup']) {
      const children = (el.props['children'] as CanvasElement[] | undefined) ?? [];
      return [el, ...flatten(children)];
    }
    return [el];
  });
}

/** Every element in the canvas — across all pages and the header/footer zones,
 *  including elements nested inside groups. */
export function flattenCanvasElements(canvas: CanvasState): CanvasElement[] {
  const zoneElements = [canvas.header?.elements ?? [], canvas.footer?.elements ?? []].flat();
  const pageElements = canvas.pages.flatMap((p) => p.elements);
  return flatten([...pageElements, ...zoneElements]);
}

/** True when the canvas contains at least one interactive native signature
 *  field (anywhere: page, zone, or inside a group). */
export function hasSignatureField(canvas: CanvasState): boolean {
  return flattenCanvasElements(canvas).some((el) => el.type === SIGNATURE_FIELD);
}

export interface SignatureFieldPlacement {
  element: CanvasElement;
  page: CanvasPage;
  /** 1-based index of the page the field sits on. */
  pageNumber: number;
  /** Height (pt) of the reserved header band the renderers push the body down by,
   *  so the signature area lands on the same spot as the printed placeholder. 0
   *  when no header is enabled. */
  headerOffset: number;
}

/** Locate the native signature field for coordinate extraction. Only top-level
 *  page elements are considered (a field nested in a group or placed in a shared
 *  header/footer zone has no single resolvable page position, so it is skipped
 *  for area extraction even though `hasSignatureField` still counts it). */
export function findSignatureField(
  canvas: CanvasState,
): SignatureFieldPlacement | null {
  const headerOffset = canvas.header && canvas.header.enabled !== false ? canvas.header.height ?? 40 : 0;
  for (let i = 0; i < canvas.pages.length; i++) {
    const page = canvas.pages[i]!;
    const element = page.elements.find((el) => el.type === SIGNATURE_FIELD);
    if (element) return { element, page, pageNumber: i + 1, headerOffset };
  }
  return null;
}

/** A signature field area entry: x/y/w/h as fractions (0..1) of the page box,
 *  top-left origin, with the 1-based page number. */
export interface SignatureArea {
  x: number;
  y: number;
  w: number;
  h: number;
  page: number;
}

const clamp01 = (n: number): number => Math.min(1, Math.max(0, n));

/** Translate a placed signature field into a signature field area.
 *
 *  Page elements use ABSOLUTE page coordinates and are NOT inset by the page
 *  margins — this matches the backend HTML renderer (`pageToHtml`), which is the
 *  engine signed reports always use (the engine selector forces backend when a
 *  report requires a signature). The renderer draws each element at its raw
 *  `x`/`y` inside a body box that is pushed down by the reserved header band, so
 *  the only offset is `headerOffset`. Dividing by the page box size yields the
 *  0..1 fraction (top-left origin) the signing overlay + embed expect.
 *
 *  (Adding the margins here was a bug: it shifted the overlay/embedded signature
 *  down by margin.top and right by margin.left relative to the printed
 *  placeholder, so the signature landed below its box.) */
export function toSignatureArea(placement: SignatureFieldPlacement): SignatureArea {
  const { element, page, pageNumber, headerOffset } = placement;
  const { width, height } = canvasPageSizePx(page);
  return {
    x: clamp01(element.x / width),
    y: clamp01((headerOffset + element.y) / height),
    w: clamp01(element.w / width),
    h: clamp01(element.h / height),
    page: pageNumber,
  };
}
