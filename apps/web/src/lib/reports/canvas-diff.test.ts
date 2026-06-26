import { describe, it, expect } from 'vitest';
import type { CanvasState } from '@ga10/shared';
import { diffCanvasElementIds } from './canvas-diff';

const el = (id: string, props: Record<string, unknown> = {}, over: Record<string, unknown> = {}) => ({
  id, type: 'text', x: 0, y: 0, w: 100, h: 20, locked: false, visible: true, props, ...over,
});

const canvas = (elements: ReturnType<typeof el>[], extra: Partial<CanvasState> = {}): CanvasState => ({
  schemaVersion: 1,
  pages: [{ id: 'p1', size: 'A4', orientation: 'portrait', margins: { top: 40, right: 40, bottom: 40, left: 40 }, elements }],
  selectedPageId: 'p1',
  selectedElementIds: [],
  ...extra,
} as unknown as CanvasState);

describe('diffCanvasElementIds', () => {
  it('detects added ids', () => {
    const before = canvas([el('a')]);
    const after = canvas([el('a'), el('b')]);
    expect(diffCanvasElementIds(before, after)).toEqual({ added: ['b'], removed: [], modified: [] });
  });

  it('detects removed ids', () => {
    const before = canvas([el('a'), el('b')]);
    const after = canvas([el('a')]);
    expect(diffCanvasElementIds(before, after)).toEqual({ added: [], removed: ['b'], modified: [] });
  });

  it('detects modified ids (moved / recolored)', () => {
    const before = canvas([el('a', { color: 'red' })]);
    const after = canvas([el('a', { color: 'blue' })]);
    expect(diffCanvasElementIds(before, after)).toEqual({ added: [], removed: [], modified: ['a'] });
  });

  it('reports no change for an identical canvas', () => {
    const before = canvas([el('a'), el('b')]);
    const after = canvas([el('a'), el('b')]);
    expect(diffCanvasElementIds(before, after)).toEqual({ added: [], removed: [], modified: [] });
  });

  it('diffs header/footer elements too', () => {
    const before = canvas([el('a')], { header: { enabled: true, height: 40, elements: [el('h1')] }, footer: { enabled: true, height: 40, elements: [el('f1', { content: 'x' })] } } as Partial<CanvasState>);
    const after = canvas([el('a')], { header: { enabled: true, height: 40, elements: [] }, footer: { enabled: true, height: 40, elements: [el('f1', { content: 'y' })] } } as Partial<CanvasState>);
    expect(diffCanvasElementIds(before, after)).toEqual({ added: [], removed: ['h1'], modified: ['f1'] });
  });
});
