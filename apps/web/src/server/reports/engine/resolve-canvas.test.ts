import { describe, it, expect, vi } from 'vitest';

// engine.ts imports the AI provider policy at load — stub it (no AI used here).
vi.mock('@/server/ai/providers/policy', () => ({ getClientForTask: () => ({ complete: vi.fn() }) }));

import { resolveCanvasForRender } from './resolve-canvas';
import type { SystemContext } from '../formula/functions';
import type { CanvasElement, CanvasState } from '@ga10/shared';

const system: SystemContext = {
  currentUser: { id: 'u1', name: 'Sara', email: 's@test' },
  currentDate: new Date('2026-06-02T00:00:00Z'),
  reportId: 'rep-1',
  verifyUrl: 'https://app/verify/rep-1',
};

function el(partial: Partial<CanvasElement>): CanvasElement {
  return {
    id: 'e', type: 'text', x: 0, y: 0, w: 100, h: 20, locked: false, visible: true,
    props: {}, ...partial,
  };
}

function canvasWith(elements: CanvasElement[]): CanvasState {
  return {
    schemaVersion: 1,
    pages: [{ id: 'p1', size: 'A4', orientation: 'portrait', margins: { top: 0, right: 0, bottom: 0, left: 0 }, elements }],
    selectedPageId: 'p1',
    selectedElementIds: [],
  };
}

describe('resolveCanvasForRender (P1-5)', () => {
  it('bakes a computed formula value into props.text and clears the binding', async () => {
    const canvas = canvasWith([
      el({ id: 'sum', formula: 'SUM(rows.amount)', binding: 'amount', props: { datasourceId: 'ds1' } }),
    ]);
    const data = { ds1: [{ amount: 10 }, { amount: 20 }, { amount: 30 }] };

    const out = await resolveCanvasForRender(canvas, { system, data });
    const resolved = out.pages[0]!.elements[0]!;
    expect(resolved.props['text']).toBe('60');
    expect(resolved.binding).toBeUndefined();
  });

  it('bakes the formula value into props.value too (number/qr/barcode read value, not text)', async () => {
    const canvas = canvasWith([
      el({ id: 'avg', type: 'number', formula: 'AVG(ds.saldo)', props: { datasourceId: 'ds1' } }),
    ]);
    const data = { ds1: [{ saldo: 100 }, { saldo: 50 }, { saldo: 0 }] };

    const out = await resolveCanvasForRender(canvas, { system, data });
    const resolved = out.pages[0]!.elements[0]!;
    expect(resolved.props['value']).toBe(50); // (100+50+0)/3, kept raw so the number element formats it
    expect(resolved.binding).toBeUndefined();
  });

  it('resolves system tokens but leaves data tokens for the renderer', async () => {
    const canvas = canvasWith([
      el({ id: 't', props: { text: '{{currentUser.name}} — {{beneficiary.nombre}}' } }),
    ]);
    const out = await resolveCanvasForRender(canvas, { system, data: {} });
    expect(out.pages[0]!.elements[0]!.props['text']).toBe('Sara — {{beneficiary.nombre}}');
  });

  it('resolves the verify URL token in a QR value', async () => {
    const canvas = canvasWith([
      el({ id: 'qr', type: 'qr', props: { value: '{{verifyUrl}}' } }),
    ]);
    const out = await resolveCanvasForRender(canvas, { system, data: {} });
    expect(out.pages[0]!.elements[0]!.props['value']).toBe('https://app/verify/rep-1');
  });

  it('does not mutate the input canvas', async () => {
    const canvas = canvasWith([el({ id: 't', props: { text: '{{currentUser.id}}' } })]);
    await resolveCanvasForRender(canvas, { system, data: {} });
    expect(canvas.pages[0]!.elements[0]!.props['text']).toBe('{{currentUser.id}}');
  });
});
