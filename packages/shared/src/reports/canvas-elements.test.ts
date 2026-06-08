import { describe, it, expect } from 'vitest';
import type { CanvasElement, CanvasPage, CanvasState } from '../types/reports';
import {
  hasDocusealSignature,
  findDocusealSignaturePlacement,
  canvasPageSizePx,
  toDocusealArea,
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

describe('hasDocusealSignature', () => {
  it('is false for a canvas with no signature field', () => {
    expect(hasDocusealSignature(canvas([page([el({ type: 'text' })])]))).toBe(false);
  });

  it('detects a field on a page', () => {
    expect(hasDocusealSignature(canvas([page([el({ type: 'docuseal-signature' })])]))).toBe(true);
  });

  it('detects a field inside a header zone', () => {
    const c = canvas([page([])], {
      header: { enabled: true, height: 40, elements: [el({ type: 'docuseal-signature' })] },
    });
    expect(hasDocusealSignature(c)).toBe(true);
  });

  it('detects a field nested in a group', () => {
    const group = el({
      type: 'conditional',
      props: { isGroup: true, children: [el({ type: 'docuseal-signature', id: 'inner' })] },
    });
    expect(hasDocusealSignature(canvas([page([group])]))).toBe(true);
  });
});

describe('findDocusealSignaturePlacement', () => {
  it('returns the 1-based page number of the field', () => {
    const c = canvas([
      page([el({ type: 'text' })], { id: 'p1' }),
      page([el({ type: 'docuseal-signature', id: 'sig' })], { id: 'p2' }),
    ]);
    const placement = findDocusealSignaturePlacement(c);
    expect(placement?.element.id).toBe('sig');
    expect(placement?.pageNumber).toBe(2);
  });

  it('returns null when there is no top-level field', () => {
    expect(findDocusealSignaturePlacement(canvas([page([el({ type: 'text' })])]))).toBeNull();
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

describe('toDocusealArea', () => {
  it('translates element coords (offset by margins) into 0..1 page fractions', () => {
    const p = page([el({ type: 'docuseal-signature', x: 100, y: 200, w: 180, h: 70 })]);
    const placement = findDocusealSignaturePlacement(canvas([p]))!;
    const area = toDocusealArea(placement);
    expect(area.x).toBeCloseTo((36 + 100) / 595.28, 5);
    expect(area.y).toBeCloseTo((36 + 200) / 841.89, 5);
    expect(area.w).toBeCloseTo(180 / 595.28, 5);
    expect(area.h).toBeCloseTo(70 / 841.89, 5);
    expect(area.page).toBe(1);
  });

  it('clamps fractions into [0, 1]', () => {
    const p = page([el({ type: 'docuseal-signature', x: 5000, y: 5000, w: 5000, h: 5000 })]);
    const area = toDocusealArea(findDocusealSignaturePlacement(canvas([p]))!);
    for (const v of [area.x, area.y, area.w, area.h]) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
    }
  });
});
