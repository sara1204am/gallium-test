// Helpers for locating the interactive DocuSeal signature field in a canvas.
//
// Shared single source of truth for three callers that must agree:
//   - the designer reducer (enforces "only one per template"),
//   - the template save path (derives requiresDocusealSignature from presence),
//   - the worker (translates the field's position into a DocuSeal field area).

import type { CanvasElement, CanvasPage, CanvasState, PageSize } from '../types/reports';

const DOCUSEAL_SIGNATURE: CanvasElement['type'] = 'docuseal-signature';

// Portrait page dimensions in points, used as the px size of the rendered page
// container (see backend-html-renderer's `.report-page`). Landscape swaps them.
// Single source of truth: the HTML renderer imports this so element coordinates
// and DocuSeal field areas share the exact same page box.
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

/** True when the canvas contains at least one interactive DocuSeal signature
 *  field (anywhere: page, zone, or inside a group). */
export function hasDocusealSignature(canvas: CanvasState): boolean {
  return flattenCanvasElements(canvas).some((el) => el.type === DOCUSEAL_SIGNATURE);
}

export interface DocusealSignaturePlacement {
  element: CanvasElement;
  page: CanvasPage;
  /** 1-based index of the page the field sits on (DocuSeal `areas.page`). */
  pageNumber: number;
  /** Height (pt) of the reserved header band the renderers push the body down by,
   *  so the DocuSeal area lands on the same spot as the printed placeholder. 0
   *  when no header is enabled. */
  headerOffset: number;
}

/** Locate the DocuSeal signature field for coordinate extraction. Only top-level
 *  page elements are considered (a field nested in a group or placed in a shared
 *  header/footer zone has no single resolvable page position, so it is skipped
 *  for area extraction even though `hasDocusealSignature` still counts it). */
export function findDocusealSignaturePlacement(
  canvas: CanvasState,
): DocusealSignaturePlacement | null {
  const headerOffset = canvas.header && canvas.header.enabled !== false ? canvas.header.height ?? 40 : 0;
  for (let i = 0; i < canvas.pages.length; i++) {
    const page = canvas.pages[i]!;
    const element = page.elements.find((el) => el.type === DOCUSEAL_SIGNATURE);
    if (element) return { element, page, pageNumber: i + 1, headerOffset };
  }
  return null;
}

/** A DocuSeal `areas[]` entry: x/y/w/h as fractions (0..1) of the page box,
 *  top-left origin, with the 1-based page number. */
export interface DocusealArea {
  x: number;
  y: number;
  w: number;
  h: number;
  page: number;
}

const clamp01 = (n: number): number => Math.min(1, Math.max(0, n));

/** Translate a placed signature field into a DocuSeal field area. Element
 *  coordinates are relative to the page's content box (inset by the margins),
 *  so the on-page position is `margin + element offset`; dividing by the page
 *  box size yields the 0..1 fraction DocuSeal expects. */
export function toDocusealArea(placement: DocusealSignaturePlacement): DocusealArea {
  const { element, page, pageNumber, headerOffset } = placement;
  const { width, height } = canvasPageSizePx(page);
  const ml = page.margins?.left ?? 0;
  const mt = page.margins?.top ?? 0;
  return {
    x: clamp01((ml + element.x) / width),
    // Body is offset down by the reserved header band in the renderers, so the
    // printed placeholder — and therefore the DocuSeal field — sits at
    // headerOffset + element.y.
    y: clamp01((mt + headerOffset + element.y) / height),
    w: clamp01(element.w / width),
    h: clamp01(element.h / height),
    page: pageNumber,
  };
}
