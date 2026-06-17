import { describe, it, expect } from 'vitest';
import type { CanvasElement, CanvasPage, CanvasState } from '../types/reports';
import {
  hasSignatureField,
  findSignatureField,
  canvasPageSizePx,
  toSignatureArea,
} from './canvas-elements';

function el(partial: Partial<CanvasElement> & Pick<CanvasElement, 'type'>): CanvasElement {
  return {
    id: partial.id ?? 'e1',
    type: partial.type,
    x: partial.x ?? 0,
    y: partial.y ?? 0,
    w: partial.w ?? 100,
    h: partial.h ?? 40,
    locked: false,
    visible: true,
    props: partial.props ?? {},
  };
}

function page(elements: CanvasElement[], over: Partial<CanvasPage> = {}): CanvasPage {
  return {
    id: over.id ?? 'page-1',
    size: over.size ?? 'A4',
    orientation: over.orientation ?? 'portrait',
    margins: over.margins ?? { top: 36, right: 36, bottom: 36, left: 36 },
    elements,
  };
}

function canvas(pages: CanvasPage[], over: Partial<CanvasState> = {}): CanvasState {
  return {
    schemaVersion: 1,
    pages,
    selectedPageId: pages[0]?.id ?? null,
    selectedElementIds: [],
    ...over,
  };
}

describe('hasSignatureField', () => {
  it('is false for a canvas with no signature field', () => {
    expect(hasSignatureField(canvas([page([el({ type: 'text' })])]))).toBe(false);
  });

  it('detects a field on a page', () => {
    expect(hasSignatureField(canvas([page([el({ type: 'signature-field' })])]))).toBe(true);
  });

  it('detects a field inside a header zone', () => {
    const c = canvas([page([])], {
      header: { enabled: true, height: 40, elements: [el({ type: 'signature-field' })] },
    });
    expect(hasSignatureField(c)).toBe(true);
  });

  it('detects a field nested in a group', () => {
    const group = el({
      type: 'conditional',
      props: { isGroup: true, children: [el({ type: 'signature-field', id: 'inner' })] },
    });
    expect(hasSignatureField(canvas([page([group])]))).toBe(true);
  });
});

describe('findSignatureField', () => {
  it('returns the 1-based page number of the field', () => {
    const c = canvas([
      page([el({ type: 'text' })], { id: 'p1' }),
      page([el({ type: 'signature-field', id: 'sig' })], { id: 'p2' }),
    ]);
    const placement = findSignatureField(c);
    expect(placement?.element.id).toBe('sig');
    expect(placement?.pageNumber).toBe(2);
  });

  it('returns null when there is no top-level field', () => {
    expect(findSignatureField(canvas([page([el({ type: 'text' })])]))).toBeNull();
  });
});

describe('canvasPageSizePx', () => {
  it('returns portrait A4 dimensions', () => {
    expect(canvasPageSizePx(page([], { size: 'A4', orientation: 'portrait' }))).toEqual({ width: 595.28, height: 841.89 });
  });

  it('swaps dimensions for landscape', () => {
    expect(canvasPageSizePx(page([], { size: 'A4', orientation: 'landscape' }))).toEqual({ width: 841.89, height: 595.28 });
  });
});

describe('toSignatureArea', () => {
  it('translates absolute element coords (no margin inset) into 0..1 page fractions', () => {
    const p = page([el({ type: 'signature-field', x: 100, y: 200, w: 180, h: 70 })]);
    const placement = findSignatureField(canvas([p]))!;
    const area = toSignatureArea(placement);
    // Elements are absolute page coords — margins are NOT added (matches the
    // backend renderer the signed PDF is produced by).
    expect(area.x).toBeCloseTo(100 / 595.28, 5);
    expect(area.y).toBeCloseTo(200 / 841.89, 5);
    expect(area.w).toBeCloseTo(180 / 595.28, 5);
    expect(area.h).toBeCloseTo(70 / 841.89, 5);
    expect(area.page).toBe(1);
  });

  it('offsets y by the reserved header band only (not the margins)', () => {
    const c = canvas([page([el({ type: 'signature-field', x: 0, y: 0, w: 100, h: 40 })])], {
      header: { enabled: true, height: 50, elements: [] },
    });
    const area = toSignatureArea(findSignatureField(c)!);
    expect(area.x).toBeCloseTo(0, 5); // no margin.left inset
    expect(area.y).toBeCloseTo(50 / 841.89, 5); // header band, no margin.top
  });

  it('clamps fractions into [0, 1]', () => {
    const p = page([el({ type: 'signature-field', x: 5000, y: 5000, w: 5000, h: 5000 })]);
    const area = toSignatureArea(findSignatureField(canvas([p]))!);
    for (const v of [area.x, area.y, area.w, area.h]) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
    }
  });
});
