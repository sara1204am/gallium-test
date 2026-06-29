/**
 * Tests for POST /api/reports/wizard/ai-generate-layout.
 *
 * The route asks the LLM for a SEMANTIC layout spec, then runs the deterministic
 * auto-layout engine to produce a CanvasState with non-overlapping geometry. Here
 * the LLM is mocked to return a fixed spec; we assert the engine ran and the
 * output is a valid, overlap-free CanvasState.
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

// The route's import graph transitively loads the entity-audit BullMQ queue
// (route → … → prisma-audit → entity-audit.queue), which reads
// `bullmqConnection.connection` at module load. Mock both exports so the queue
// constructs without a real Redis. Matches the pattern in push-fanout.test.ts.
vi.mock('@/server/redis', () => ({ redis: {}, bullmqConnection: { connection: {} } }));
vi.mock('@/server/http/rate-limit', () => ({ consumeRateLimit: vi.fn(async () => undefined) }));

const complete = vi.hoisted(() => vi.fn());
vi.mock('@/server/ai/client', () => ({ llm: () => ({ complete }) }));

import { POST } from './route';

const rctx = { params: Promise.resolve({}) };
function req(body: unknown): NextRequest {
  return new NextRequest('http://localhost/api/reports/wizard/ai-generate-layout', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
}

const validBody = {
  name: 'Ventas',
  rowMode: 'multiple' as const,
  columns: [
    { key: 'mes', label: 'Mes', type: 'date' as const },
    { key: 'region', label: 'Región', type: 'text' as const },
    { key: 'total', label: 'Total', type: 'currency' as const },
  ],
  sampleData: [{ mes: '2026-01-01', region: 'Norte', total: 1200 }],
};

beforeEach(() => vi.clearAllMocks());

describe('POST /api/reports/wizard/ai-generate-layout', () => {
  it('turns the AI spec into a CanvasState (engine ran, geometry present)', async () => {
    complete.mockResolvedValue({
      text: JSON.stringify({
        title: 'Ventas',
        blocks: [
          { type: 'table', columns: [{ field: 'mes', header: 'Mes', format: 'date' }, { field: 'total', header: 'Total', format: 'currency' }] },
          { type: 'chart', chartType: 'bar', xField: 'mes', yField: 'total' },
        ],
      }),
    });

    const res = await POST(req(validBody), rctx);
    expect(res.status).toBe(200);
    const { canvas, explain } = await res.json();

    // Structured explanation accompanies the canvas (for the proposal panel).
    expect(explain.summary.length).toBeGreaterThan(0);
    expect(explain.summary.some((s: { type: string }) => s.type === 'table')).toBe(true);

    expect(canvas.schemaVersion).toBe(1);
    expect(canvas.pages.length).toBeGreaterThanOrEqual(1);
    const els = canvas.pages[0].elements;
    // The engine produced real geometry (not pixels from the AI).
    const table = els.find((e: { type: string }) => e.type === 'table');
    const chart = els.find((e: { type: string }) => e.type === 'chart');
    expect(table.w).toBe(515);
    // date x-axis → line (heuristic override), and chart sits below the table.
    expect(chart.props.chartType).toBe('line');
    expect(chart.y).toBeGreaterThanOrEqual(table.y + table.h);
    // header has the title.
    expect(canvas.header.elements.some((e: { props: { content?: string } }) => e.props.content === 'Ventas')).toBe(true);
  });

  it('rejects a malformed AI spec with 500 (engine never receives pixels)', async () => {
    complete.mockResolvedValue({ text: JSON.stringify({ pages: [{ x: 1 }] }) }); // old-style, invalid spec
    const res = await POST(req(validBody), rctx);
    expect(res.status).toBe(500);
  });

  it('400s on an invalid body (strict schema)', async () => {
    const res = await POST(req({ name: 'x', rowMode: 'multiple', columns: [], evil: 1 }), rctx);
    expect(res.status).toBe(400);
    expect(complete).not.toHaveBeenCalled();
  });
});
