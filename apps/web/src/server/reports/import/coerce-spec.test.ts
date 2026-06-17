import { describe, expect, it } from 'vitest';
import { recognizedSpecSchema } from '@ga10/shared';
import { coerceRecognizedSpec } from './coerce-spec';

// A spec shaped the way the refine/vision LLM actually emits it — schema-invalid
// over cosmetic drift: numeric fontWeight, extra style keys, out-of-range bbox.
const DRIFTED = {
  pages: [
    {
      size: 'A4',
      orientation: 'portrait',
      blocks: [
        {
          id: 'b1',
          type: 'text',
          bbox: { x: -0.1, y: 0.05, w: 1.4, h: 0.06 },
          role: 'header',
          text: 'ACME',
          confidence: 1.7,
          style: { color: '#111', fontSize: 26, align: 'left', fontWeight: '700', letterSpacing: 2 },
        },
        {
          id: 'b2',
          type: 'table',
          bbox: { x: 0.06, y: 0.22, w: 0.88, h: 0.24 },
          role: 'body',
          confidence: 0.9,
          style: { fontWeight: '400', headerBackground: '#eee', borderColor: '#ccc' },
        },
      ],
    },
  ],
  palette: { primary: '#000', secondary: '#666', background: '#fff', extra: 'nope' },
  fontFamily: 'sans-serif',
  detectedVariables: ['invoiceNumber'],
};

describe('coerceRecognizedSpec', () => {
  it('produces output that passes the strict recognizedSpecSchema', () => {
    const parsed = recognizedSpecSchema.safeParse(coerceRecognizedSpec(DRIFTED));
    expect(parsed.success).toBe(true);
  });

  it('maps numeric/string CSS font weights to the normal|bold enum', () => {
    const out = coerceRecognizedSpec(DRIFTED) as typeof DRIFTED;
    expect(out.pages[0]!.blocks[0]!.style!.fontWeight).toBe('bold'); // 700 -> bold
    expect(out.pages[0]!.blocks[1]!.style!.fontWeight).toBe('normal'); // 400 -> normal
  });

  it('strips unknown style/palette keys', () => {
    const out = coerceRecognizedSpec(DRIFTED) as Record<string, never>;
    const style = (out as never as typeof DRIFTED).pages[0]!.blocks[0]!.style as Record<string, unknown>;
    expect(style).not.toHaveProperty('letterSpacing');
    const palette = (out as never as typeof DRIFTED).palette as Record<string, unknown>;
    expect(palette).not.toHaveProperty('extra');
  });

  it('clamps out-of-range bbox and confidence into [0,1]', () => {
    const out = coerceRecognizedSpec(DRIFTED) as typeof DRIFTED;
    const b = out.pages[0]!.blocks[0]!;
    expect(b.bbox.x).toBe(0);
    expect(b.bbox.w).toBe(1);
    expect(b.confidence).toBe(1);
  });

  it('keeps a valid shape kind + fill/border style, drops an invalid kind', () => {
    const input = {
      pages: [{ size: 'A4', orientation: 'portrait', blocks: [
        { id: 's1', type: 'shape', shape: 'ellipse', rotation: 30, bbox: { x: 0.1, y: 0.2, w: 0.6, h: 0.08 }, role: 'body', confidence: 0.9,
          style: { backgroundColor: '#eef2ff', borderColor: '#3b82f6', borderWidth: 2, junk: 'x' } },
        { id: 's2', type: 'shape', shape: 'star', bbox: { x: 0.1, y: 0.4, w: 0.3, h: 0.1 }, role: 'body', confidence: 0.8 },
      ] }],
      palette: { primary: '#000', secondary: '#666', background: '#fff' },
      fontFamily: 'sans-serif',
      detectedVariables: [],
    };
    const out = coerceRecognizedSpec(input) as typeof input;
    const b1 = out.pages[0]!.blocks[0]! as Record<string, unknown>;
    expect(b1.shape).toBe('ellipse');
    expect(b1.rotation).toBe(30);
    const style = b1.style as Record<string, unknown>;
    expect(style).toMatchObject({ backgroundColor: '#eef2ff', borderColor: '#3b82f6', borderWidth: 2 });
    expect(style).not.toHaveProperty('junk');
    // invalid kind stripped → still schema-valid (shape becomes undefined)
    expect((out.pages[0]!.blocks[1]! as Record<string, unknown>).shape).toBeUndefined();
    expect(recognizedSpecSchema.safeParse(coerceRecognizedSpec(input)).success).toBe(true);
  });

  it('returns non-object input unchanged (lets the schema report the real error)', () => {
    expect(coerceRecognizedSpec(null)).toBeNull();
    expect(coerceRecognizedSpec('x')).toBe('x');
  });
});
