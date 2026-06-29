import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

// This route is NOT withAuth — it is a trusted worker→web endpoint guarded by a
// shared secret (x-internal-secret). Mock the env secret + the resolver service.
vi.mock('@/server/env', () => ({ env: { INTERNAL_API_SECRET: 'shh-secret' } }));
const resolvePublishedDatasources = vi.fn();
vi.mock('@/server/services/report-subscription.service', () => ({
  resolvePublishedDatasources: (...a: unknown[]) => resolvePublishedDatasources(...a),
}));

async function callPost(body: unknown, secret?: string): Promise<Response> {
  const { POST } = await import('./route');
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (secret !== undefined) headers['x-internal-secret'] = secret;
  const req = new NextRequest('http://localhost/api/reports/internal/resolve', {
    method: 'POST', body: JSON.stringify(body), headers,
  });
  return POST(req);
}

const goodBody = { templateId: 't1', params: {}, userId: 'user-1' };

describe('POST /api/reports/internal/resolve', () => {
  beforeEach(() => resolvePublishedDatasources.mockReset());

  it('resolves datasources with the correct secret (200)', async () => {
    resolvePublishedDatasources.mockResolvedValue([{ id: 1 }]);
    const res = await callPost(goodBody, 'shh-secret');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ resolvedData: [{ id: 1 }] });
  });

  it('401 without the shared secret', async () => {
    const res = await callPost(goodBody);
    expect(res.status).toBe(401);
    expect(resolvePublishedDatasources).not.toHaveBeenCalled();
  });

  it('401 with a wrong secret', async () => {
    const res = await callPost(goodBody, 'wrong-secret-x');
    expect(res.status).toBe(401);
  });

  it('400 on an invalid body', async () => {
    const res = await callPost({ params: {} }, 'shh-secret');
    expect(res.status).toBe(400);
    expect(resolvePublishedDatasources).not.toHaveBeenCalled();
  });

  it('404 when the template is unknown', async () => {
    resolvePublishedDatasources.mockResolvedValue(null);
    const res = await callPost(goodBody, 'shh-secret');
    expect(res.status).toBe(404);
  });
});
