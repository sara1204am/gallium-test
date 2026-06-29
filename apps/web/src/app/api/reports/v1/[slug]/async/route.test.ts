import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

// API-key authenticated endpoint (NOT withAuth). Mock the enqueue service.
const enqueueV1Report = vi.fn();
vi.mock('@/server/services/report-v1-api.service', () => ({
  enqueueV1Report: (...a: unknown[]) => enqueueV1Report(...a),
}));

const SLUG = 'monthly-summary';
const params = Promise.resolve({ slug: SLUG });
async function callPost(body: unknown, apiKey?: string): Promise<Response> {
  const { POST } = await import('./route');
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (apiKey !== undefined) headers['x-api-key'] = apiKey;
  const req = new NextRequest(`http://localhost/api/reports/v1/${SLUG}/async`, {
    method: 'POST', body: JSON.stringify(body), headers,
  });
  return POST(req, { params });
}

describe('POST /api/reports/v1/[slug]/async', () => {
  // Reset WITH a benign resolved default: a vi.fn left "reset then rejected"
  // trips vitest 2.x unhandled-rejection tracking even when the route catches it.
  beforeEach(() => enqueueV1Report.mockReset().mockResolvedValue({ jobId: 'j', generatedReportId: 'g' }));

  it('enqueues a report (202)', async () => {
    enqueueV1Report.mockResolvedValue({ jobId: 'j1', generatedReportId: 'g1' });
    const res = await callPost({ params: {}, output: 'pdf' }, 'key-abc');
    expect(res.status).toBe(202);
    expect(await res.json()).toEqual({ jobId: 'j1', generatedReportId: 'g1' });
  });

  it('401 when the API key header is missing', async () => {
    const res = await callPost({ params: {} });
    expect(res.status).toBe(401);
    expect(enqueueV1Report).not.toHaveBeenCalled();
  });

  it('400 on an invalid body (unknown field, .strict)', async () => {
    const res = await callPost({ bogus: true }, 'key-abc');
    expect(res.status).toBe(400);
    expect(enqueueV1Report).not.toHaveBeenCalled();
  });

  it('maps a typed service error (e.g. 403) via fromHttpError', async () => {
    const { ForbiddenError } = await import('@/server/http/errors');
    enqueueV1Report.mockRejectedValueOnce(new ForbiddenError('quota_exceeded'));
    expect((await callPost({ params: {} }, 'key-abc')).status).toBe(403);
  });
});
