/**
 * Tests for GET /api/reports/admin/metrics.
 * Focus (C-7): the route returns avg generation time (from BullMQ completed-job
 * timestamps) and the active workers + their live progress.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('@/server/http/with-auth', () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const withAuth = (handler: any) => async (req: any) => {
    const { fromHttpError } = await import('@/server/http/response');
    const { HttpError } = await import('@/server/http/errors');
    try {
      return await handler({ req, ctx: {}, claims: { sub: 'admin-1', roles: ['admin'] } });
    } catch (e) {
      if (e instanceof HttpError) return fromHttpError(e);
      return Response.json({ error: { code: 'internal' } }, { status: 500 });
    }
  };
  return { withAuth };
});

const queue = vi.hoisted(() => ({
  getWaitingCount: vi.fn(async () => 1),
  getActiveCount: vi.fn(async () => 2),
  getCompletedCount: vi.fn(async () => 10),
  getFailedCount: vi.fn(async () => 0),
  getDelayedCount: vi.fn(async () => 0),
  getCompleted: vi.fn(async () => [] as unknown[]),
  getActive: vi.fn(async () => [] as unknown[]),
}));
vi.mock('@/server/queues/report-generate.queue', () => ({ reportGenerateQueue: queue }));

vi.mock('@/server/prisma', () => ({
  prisma: {
    $queryRaw: vi.fn(async () => []),
    generatedReport: { count: vi.fn(async () => 0) },
  },
}));

const redisGet = vi.hoisted(() => vi.fn(async (_k?: string) => null as string | null));
vi.mock('@/server/redis', () => ({ redis: { get: redisGet } }));

import { GET } from './route';

beforeEach(() => {
  vi.clearAllMocks();
  queue.getWaitingCount.mockResolvedValue(1);
  queue.getActiveCount.mockResolvedValue(2);
  queue.getCompletedCount.mockResolvedValue(10);
  queue.getFailedCount.mockResolvedValue(0);
  queue.getDelayedCount.mockResolvedValue(0);
  queue.getCompleted.mockResolvedValue([]);
  queue.getActive.mockResolvedValue([]);
  redisGet.mockResolvedValue(null);
});

const req = () => new NextRequest('http://localhost/api/reports/admin/metrics');
const rctx = { params: Promise.resolve({}) };

describe('GET /api/reports/admin/metrics - C-7 avg time + active workers', () => {
  it('computes avg generation time from completed-job timestamps, grouped by type', async () => {
    queue.getCompleted.mockResolvedValue([
      { processedOn: 1000, finishedOn: 3000, data: { output: 'pdf' } },   // 2000ms
      { processedOn: 1000, finishedOn: 5000, data: { output: 'pdf' } },   // 4000ms
      { processedOn: 0, finishedOn: 1000, data: { output: 'docx' } },     // 1000ms
    ] as unknown[]);

    const res = await GET(req(), rctx);
    const body = await res.json();
    expect(body.avgGenerationMs).toBe(Math.round((2000 + 4000 + 1000) / 3));
    expect(body.avgGenerationMsByType.pdf).toBe(3000);
    expect(body.avgGenerationMsByType.docx).toBe(1000);
  });

  it('reports active workers with their live progress', async () => {
    queue.getActive.mockResolvedValue([
      { id: 'j1', progress: 45, data: { templateId: 't1', output: 'pdf' } },
      { id: 'j2', progress: 0, data: { templateId: 't2', output: 'docx' } },
    ] as unknown[]);

    const res = await GET(req(), rctx);
    const body = await res.json();
    expect(body.activeWorkers).toHaveLength(2);
    expect(body.activeWorkers[0]).toMatchObject({ jobId: 'j1', progress: 45, templateId: 't1' });
  });

  it('returns zeroed metrics when nothing has run', async () => {
    const res = await GET(req(), rctx);
    const body = await res.json();
    expect(body.avgGenerationMs).toBe(0);
    expect(body.avgGenerationMsByType).toEqual({});
    expect(body.activeWorkers).toEqual([]);
  });

  it('reports the cache hit rate (C-9)', async () => {
    // 3 hits, 1 miss -> 75%.
    redisGet.mockImplementation(async (k?: string) => ((k ?? '').includes('hits') ? '3' : (k ?? '').includes('misses') ? '1' : null));
    const res = await GET(req(), rctx);
    const body = await res.json();
    expect(body.cache).toEqual({ hits: 3, misses: 1, hitRate: 75 });
  });
});
