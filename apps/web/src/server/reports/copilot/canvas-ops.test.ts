import { describe, it, expect } from 'vitest';
import type { CanvasElement, CanvasState } from '@ga10/shared';
import { applyCanvasOps, canvasOpsSchema } from './canvas-ops';

function el(id: string, over: Partial<CanvasElement> = {}): CanvasElement {
  return { id, type: 'text', x: 0, y: 0, w: 100, h: 20, locked: false, visible: true, props: { content: id }, style: {}, ...over };
}

function canvas(): CanvasState {
  return {
    schemaVersion: 1,
    pages: [{ id: 'p1', size: 'A4', orientation: 'portrait', margins: { top: 40, right: 40, bottom: 40, left: 40 }, elements: [el('a'), el('b')] }],
    selectedPageId: 'p1',
    selectedElementIds: [],
    theme: { primaryColor: '#000000', fontFamily: 'Inter' },
    header: { enabled: true, height: 50, elements: [el('title', { props: { content: 'Titulo' } })] },
    footer: { enabled: true, height: 30, elements: [] },
  };
}

describe('applyCanvasOps (copilot patch applier)', () => {
  it('updates an element and PRESERVES the others (no work lost)', () => {
    const r = applyCanvasOps(canvas(), [{ op: 'update', id: 'a', patch: { x: 50, style: { fontSize: 22 } } }]);
    const els = r.canvas.pages[0]!.elements;
    const a = els.find((e) => e.id === 'a')!;
    const b = els.find((e) => e.id === 'b')!;
    expect(a.x).toBe(50);
    expect(a.style?.fontSize).toBe(22);
    expect(a.props['content']).toBe('a');     // props preserved (merge, not replace)
    expect(b).toEqual(el('b'));               // untouched element identical
    expect(r.applied).toBe(1);
  });

  it('merges props instead of replacing them', () => {
    const r = applyCanvasOps(canvas(), [{ op: 'update', id: 'a', patch: { props: { color: 'red' } } }]);
    const a = r.canvas.pages[0]!.elements.find((e) => e.id === 'a')!;
    expect(a.props).toEqual({ content: 'a', color: 'red' });
  });

  it('removes an element by id', () => {
    const r = applyCanvasOps(canvas(), [{ op: 'remove', id: 'b' }]);
    expect(r.canvas.pages[0]!.elements.map((e) => e.id)).toEqual(['a']);
  });

  it('targets elements in the header zone', () => {
    const r = applyCanvasOps(canvas(), [{ op: 'update', id: 'title', patch: { style: { color: '#ff0000' } } }]);
    expect(r.canvas.header!.elements[0]!.style?.color).toBe('#ff0000');
  });

  it('adds a new element to a zone', () => {
    const r = applyCanvasOps(canvas(), [{ op: 'add', zone: 'footer', element: { type: 'text', x: 0, y: 0, w: 100, h: 12, props: { content: 'nota' } } }]);
    expect(r.canvas.footer!.elements).toHaveLength(1);
    expect(r.canvas.footer!.elements[0]!.props['content']).toBe('nota');
  });

  it('merges the theme', () => {
    const r = applyCanvasOps(canvas(), [{ op: 'setTheme', patch: { primaryColor: '#123456' } }]);
    expect(r.canvas.theme).toEqual({ primaryColor: '#123456', fontFamily: 'Inter' });
  });

  it('skips an unknown id (reported) and still applies the rest', () => {
    const r = applyCanvasOps(canvas(), [
      { op: 'update', id: 'ghost', patch: { x: 1 } },
      { op: 'update', id: 'a', patch: { x: 99 } },
    ]);
    expect(r.applied).toBe(1);
    expect(r.skipped).toEqual([{ op: 'update', id: 'ghost', reason: 'element_not_found' }]);
    expect(r.canvas.pages[0]!.elements.find((e) => e.id === 'a')!.x).toBe(99);
  });

  it('the input canvas is not mutated (immutability)', () => {
    const c = canvas();
    applyCanvasOps(c, [{ op: 'update', id: 'a', patch: { x: 500 } }]);
    expect(c.pages[0]!.elements.find((e) => e.id === 'a')!.x).toBe(0);
  });
});

describe('canvasOpsSchema (strict validation)', () => {
  it('rejects an unknown op', () => {
    expect(canvasOpsSchema.safeParse({ ops: [{ op: 'nuke', id: 'a' }] }).success).toBe(false);
  });
  it('accepts a valid op list', () => {
    expect(canvasOpsSchema.safeParse({ ops: [{ op: 'remove', id: 'a' }] }).success).toBe(true);
  });
});
