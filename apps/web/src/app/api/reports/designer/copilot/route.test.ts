/**
 * Tests for POST /api/reports/designer/copilot.
 * The LLM is mocked to return edit operations; we assert the route applies them to
 * the supplied canvas and preserves untouched elements.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('@/server/http/with-auth', () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const withAuth = (handler: any) => async (req: any) => {
    const { fromHttpError } = await import('@/server/http/response');
    const { HttpError } = await import('@/server/http/errors');
    try {
      return await handler({ req, ctx: {}, claims: { sub: 'u1', roles: [] }, params: {} });
    } catch (e) {
      if (e instanceof HttpError) return fromHttpError(e);
      return Response.json({ error: { code: 'internal' } }, { status: 500 });
    }
  };
  return { withAuth };
});
vi.mock('@/server/redis', () => ({ redis: {} }));
vi.mock('@/server/http/rate-limit', () => ({ consumeRateLimit: vi.fn(async () => undefined) }));
const complete = vi.hoisted(() => vi.fn());
vi.mock('@/server/ai/client', () => ({ llm: () => ({ complete }) }));

import { POST } from './route';

const rctx = { params: Promise.resolve({}) };
const baseCanvas = {
  schemaVersion: 1,
  pages: [{ id: 'p1', size: 'A4', orientation: 'portrait', margins: { top: 40, right: 40, bottom: 40, left: 40 },
    elements: [
      { id: 'title', type: 'text', x: 40, y: 40, w: 400, h: 24, locked: false, visible: true, props: { content: 'Reporte' }, style: { fontSize: 14 } },
      { id: 'chart', type: 'chart', x: 40, y: 80, w: 515, h: 200, locked: false, visible: true, props: { chartType: 'bar', datasourceId: '__ds__' }, style: {} },
    ] }],
  selectedPageId: 'p1',
  selectedElementIds: [],
};
function req(body: unknown): NextRequest {
  return new NextRequest('http://localhost/api/reports/designer/copilot', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
}
beforeEach(() => vi.clearAllMocks());

describe('POST /api/reports/designer/copilot', () => {
  it('applies the AI ops and preserves untouched elements', async () => {
    complete.mockResolvedValue({ text: JSON.stringify({ ops: [
      { op: 'update', id: 'title', patch: { style: { fontSize: 28, color: '#2563eb' } } },
      { op: 'remove', id: 'chart' },
    ] }) });

    const res = await POST(req({ command: 'agranda el título y borra el gráfico', canvasState: baseCanvas }), rctx);
    expect(res.status).toBe(200);
    const out = await res.json();

    expect(out.applied).toBe(2);
    const els = out.canvasState.pages[0].elements;
    expect(els.map((e: { id: string }) => e.id)).toEqual(['title']);      // chart removed
    expect(els[0].style.fontSize).toBe(28);                                // title restyled
    expect(els[0].props.content).toBe('Reporte');                          // content preserved
  });

  it('reports skipped ops for unknown ids without failing', async () => {
    complete.mockResolvedValue({ text: JSON.stringify({ ops: [{ op: 'update', id: 'ghost', patch: { x: 1 } }] }) });
    const res = await POST(req({ command: 'x', canvasState: baseCanvas }), rctx);
    const out = await res.json();
    expect(res.status).toBe(200);
    expect(out.applied).toBe(0);
    expect(out.skipped[0].reason).toBe('element_not_found');
  });

  it('400s on an invalid body (missing command)', async () => {
    const res = await POST(req({ canvasState: baseCanvas }), rctx);
    expect(res.status).toBe(400);
    expect(complete).not.toHaveBeenCalled();
  });
});
