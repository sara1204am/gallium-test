import { describe, it, expect } from 'vitest';
import { parseEnvelope } from '@ga10/shared';

const validCanvas = {
  schemaVersion: 1,
  pages: [{
    id: 'p1', size: 'A4', orientation: 'portrait',
    margins: { top: 40, right: 40, bottom: 40, left: 40 },
    elements: [{ id: 'e1', type: 'text', x: 0, y: 0, w: 100, h: 20, locked: false, visible: true, props: { content: 'hi' } }],
  }],
  selectedPageId: 'p1',
  selectedElementIds: [],
};

describe('parseEnvelope (canvas import)', () => {
  it('accepts a full export envelope (canvasState + datasources)', () => {
    const r = parseEnvelope(JSON.stringify({
      generator: 'Gallium Reports Canvas', version: '1', exportedAt: 'x',
      canvasState: validCanvas, datasources: [{ id: 'ds1', type: 'static', data: [] }],
    }));
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.canvasState.pages).toHaveLength(1);
      expect(r.datasources).toHaveLength(1);
    }
  });

  it('accepts a bare canvasState (no envelope) → empty datasources', () => {
    const r = parseEnvelope(JSON.stringify(validCanvas));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.datasources).toEqual([]);
  });

  it('rejects invalid JSON', () => {
    expect(parseEnvelope('{ not json')).toEqual({ ok: false, error: 'invalid_json' });
  });

  it('rejects an oversized payload before parsing (defense-in-depth)', () => {
    const huge = `${' '.repeat(4_000_001)}`;
    expect(parseEnvelope(huge)).toEqual({ ok: false, error: 'invalid_json' });
  });

  it('rejects an unsupported schemaVersion', () => {
    expect(parseEnvelope(JSON.stringify({ ...validCanvas, schemaVersion: 2 }))).toEqual({ ok: false, error: 'unsupported_version' });
  });

  it('rejects a malformed canvas (missing pages)', () => {
    const r = parseEnvelope(JSON.stringify({ schemaVersion: 1, selectedPageId: null, selectedElementIds: [] }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toBe('invalid_schema');
  });
});
