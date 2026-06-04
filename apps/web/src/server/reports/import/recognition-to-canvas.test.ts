import { describe, expect, it } from 'vitest';
import type { RecognizedSpec } from '@ga10/shared';
import { buildCanvasFromRecognition } from './recognition-to-canvas';

function spec(over: Partial<RecognizedSpec> = {}): RecognizedSpec {
  return {
    pages: [
      {
        size: 'A4',
        orientation: 'portrait',
        blocks: [
          {
            id: 'b1',
            type: 'text',
            bbox: { x: 0.1, y: 0.1, w: 0.5, h: 0.05 },
            role: 'header',
            text: 'Título {{titulo}}',
            confidence: 0.9,
            style: { color: '#222', fontSize: 16, align: 'center', fontWeight: 'bold' },
          },
        ],
      },
    ],
    palette: { primary: '#0a5', secondary: '#666', background: '#fff' },
    fontFamily: 'serif',
    detectedVariables: ['titulo'],
    ...over,
  };
}

describe('buildCanvasFromRecognition', () => {
  it('produces a schemaVersion-1 canvas with one page per spec page', () => {
    const canvas = buildCanvasFromRecognition(spec());
    expect(canvas.schemaVersion).toBe(1);
    expect(canvas.pages).toHaveLength(1);
    expect(canvas.pages[0]!.size).toBe('A4');
    expect(canvas.pages[0]!.orientation).toBe('portrait');
    expect(canvas.selectedPageId).toBe(canvas.pages[0]!.id);
  });

  it('scales normalized bbox to A4 points (595x842)', () => {
    const el = buildCanvasFromRecognition(spec()).pages[0]!.elements[0]!;
    expect(el.x).toBe(Math.round(0.1 * 595));
    expect(el.y).toBe(Math.round(0.1 * 842));
    expect(el.w).toBe(Math.round(0.5 * 595));
    expect(el.h).toBe(Math.round(0.05 * 842));
  });

  it('maps block type 1:1 to ElementType and copies text into props.content', () => {
    const el = buildCanvasFromRecognition(spec()).pages[0]!.elements[0]!;
    expect(el.type).toBe('text');
    expect(el.props.content).toBe('Título {{titulo}}');
    expect(el.locked).toBe(false);
    expect(el.visible).toBe(true);
  });

  it('maps style (align->textAlign) and theme from palette/fontFamily', () => {
    const canvas = buildCanvasFromRecognition(spec());
    const el = canvas.pages[0]!.elements[0]!;
    expect(el.style).toMatchObject({ color: '#222', fontSize: 16, textAlign: 'center', fontWeight: 'bold' });
    expect(canvas.theme).toEqual({ primaryColor: '#0a5', fontFamily: 'serif' });
  });

  it('maps a recognized shape block to a shape element with kind, fill + border', () => {
    const canvas = buildCanvasFromRecognition(
      spec({
        pages: [
          { size: 'A4', orientation: 'portrait', blocks: [
            {
              id: 'box',
              type: 'shape',
              shape: 'ellipse',
              rotation: 30,
              bbox: { x: 0.1, y: 0.2, w: 0.6, h: 0.08 },
              role: 'body',
              confidence: 0.9,
              style: { backgroundColor: '#eef2ff', borderColor: '#3b82f6', borderWidth: 2 },
            },
          ] },
        ],
      }),
    );
    const el = canvas.pages[0]!.elements[0]!;
    expect(el.type).toBe('shape');
    expect(el.props.shape).toBe('ellipse');
    expect(el.props.rotation).toBe(30);
    expect(el.style).toMatchObject({ backgroundColor: '#eef2ff', borderColor: '#3b82f6', borderWidth: 2 });
  });

  it('defaults a shape block with no kind to a rectangle', () => {
    const canvas = buildCanvasFromRecognition(
      spec({
        pages: [
          { size: 'A4', orientation: 'portrait', blocks: [
            { id: 's', type: 'shape', bbox: { x: 0.1, y: 0.2, w: 0.6, h: 0.08 }, role: 'body', confidence: 0.9 },
          ] },
        ],
      }),
    );
    expect(canvas.pages[0]!.elements[0]!.props.shape).toBe('rectangle');
  });

  it('omits style when the block has no detected style fields', () => {
    const canvas = buildCanvasFromRecognition(
      spec({
        pages: [
          { size: 'A4', orientation: 'portrait', blocks: [
            { id: 'b1', type: 'image', bbox: { x: 0.1, y: 0.1, w: 0.2, h: 0.1 }, role: 'body', confidence: 1 },
          ] },
        ],
      }),
    );
    expect(canvas.pages[0]!.elements[0]!.style).toBeUndefined();
  });

  it('generates unique element ids even when block ids collide', () => {
    const canvas = buildCanvasFromRecognition(
      spec({
        pages: [
          { size: 'A4', orientation: 'portrait', blocks: [
            { id: 'dup', type: 'text', bbox: { x: 0.1, y: 0.1, w: 0.2, h: 0.05 }, role: 'body', confidence: 1 },
            { id: 'dup', type: 'text', bbox: { x: 0.1, y: 0.3, w: 0.2, h: 0.05 }, role: 'body', confidence: 1 },
          ] },
        ],
      }),
    );
    const ids = canvas.pages[0]!.elements.map((e) => e.id);
    expect(new Set(ids).size).toBe(2);
  });

  it('swaps dimensions for landscape pages', () => {
    const canvas = buildCanvasFromRecognition(
      spec({ pages: [{ size: 'A4', orientation: 'landscape', blocks: [] }] }),
    );
    const el = buildCanvasFromRecognition(
      spec({
        pages: [
          { size: 'A4', orientation: 'landscape', blocks: [
            { id: 'b1', type: 'text', bbox: { x: 0, y: 0, w: 1, h: 1 }, role: 'body', confidence: 1 },
          ] },
        ],
      }),
    ).pages[0]!.elements[0]!;
    expect(canvas.pages[0]!.orientation).toBe('landscape');
    expect(el.w).toBe(842); // width is the long edge in landscape
  });

  it('pushes an overlapping later block below the earlier one (reading order)', () => {
    const canvas = buildCanvasFromRecognition(
      spec({
        pages: [
          {
            size: 'A4',
            orientation: 'portrait',
            blocks: [
              { id: 'a', type: 'text', bbox: { x: 0.1, y: 0.1, w: 0.4, h: 0.1 }, role: 'body', confidence: 1 },
              { id: 'b', type: 'text', bbox: { x: 0.1, y: 0.12, w: 0.4, h: 0.1 }, role: 'body', confidence: 1 },
            ],
          },
        ],
      }),
    );
    const els = canvas.pages[0]!.elements;
    const a = els[0]!;
    const b = els[1]!;
    expect(b.y).toBeGreaterThanOrEqual(a.y + a.h);
  });

  it('clamps an element that exceeds the page bounds back inside the page', () => {
    const canvas = buildCanvasFromRecognition(
      spec({
        pages: [
          {
            size: 'A4',
            orientation: 'portrait',
            blocks: [
              { id: 'a', type: 'image', bbox: { x: 0.9, y: 0.95, w: 0.3, h: 0.2 }, role: 'body', confidence: 1 },
            ],
          },
        ],
      }),
    );
    const el = canvas.pages[0]!.elements[0]!;
    expect(el.x + el.w).toBeLessThanOrEqual(595);
    expect(el.y + el.h).toBeLessThanOrEqual(842);
  });

  it('enforces a minimum 1pt size for elements that round to zero', () => {
    const canvas = buildCanvasFromRecognition(
      spec({
        pages: [
          { size: 'A4', orientation: 'portrait', blocks: [
            { id: 'rule', type: 'shape', bbox: { x: 0.1, y: 0.2, w: 0.5, h: 0.0001 }, role: 'body', confidence: 1 },
          ] },
        ],
      }),
    );
    const el = canvas.pages[0]!.elements[0]!;
    expect(el.h).toBeGreaterThanOrEqual(1);
    expect(el.w).toBeGreaterThanOrEqual(1);
  });
});
