import { describe, expect, it } from 'vitest';
import { recognizedSpecSchema } from './recognized-spec';

const valid = {
  pages: [
    {
      size: 'A4',
      orientation: 'portrait',
      blocks: [
        {
          id: 'b1',
          type: 'text',
          bbox: { x: 0.1, y: 0.05, w: 0.8, h: 0.06 },
          role: 'header',
          text: 'Reporte {{titulo}}',
          confidence: 0.9,
          style: { color: '#111111', fontSize: 18, align: 'center', fontWeight: 'bold' },
        },
      ],
    },
  ],
  palette: { primary: '#0a5', secondary: '#666', background: '#fff' },
  fontFamily: 'sans-serif',
  detectedVariables: ['titulo'],
};

describe('recognizedSpecSchema', () => {
  it('accepts a well-formed spec', () => {
    const r = recognizedSpecSchema.safeParse(valid);
    expect(r.success).toBe(true);
  });

  it('accepts a shape block with a kind + fill + border style', () => {
    const withShape = structuredClone(valid);
    withShape.pages[0]!.blocks.push({
      id: 'box',
      type: 'shape',
      shape: 'ellipse',
      rotation: 30,
      bbox: { x: 0.1, y: 0.2, w: 0.6, h: 0.08 },
      role: 'body',
      confidence: 0.9,
      style: { backgroundColor: '#eef2ff', borderColor: '#3b82f6', borderWidth: 2 },
    } as never);
    expect(recognizedSpecSchema.safeParse(withShape).success).toBe(true);
  });

  it('rejects an unknown shape kind', () => {
    const bad = structuredClone(valid);
    (bad.pages[0]!.blocks[0]! as Record<string, unknown>).shape = 'star';
    expect(recognizedSpecSchema.safeParse(bad).success).toBe(false);
  });

  it('rejects a bbox value outside 0..1', () => {
    const bad = structuredClone(valid);
    bad.pages[0]!.blocks[0]!.bbox.w = 1.5;
    expect(recognizedSpecSchema.safeParse(bad).success).toBe(false);
  });

  it('rejects an unknown block type', () => {
    const bad = structuredClone(valid);
    (bad.pages[0]!.blocks[0]! as { type: string }).type = 'spinner';
    expect(recognizedSpecSchema.safeParse(bad).success).toBe(false);
  });

  it('rejects stray top-level fields (strict)', () => {
    const bad = { ...structuredClone(valid), extra: 1 };
    expect(recognizedSpecSchema.safeParse(bad).success).toBe(false);
  });

  it('rejects a stray field inside a block (strict)', () => {
    const bad = structuredClone(valid);
    (bad.pages[0]!.blocks[0]! as Record<string, unknown>).extra = 1;
    expect(recognizedSpecSchema.safeParse(bad).success).toBe(false);
  });
});
