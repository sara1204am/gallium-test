import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

// This route does NOT use withAuth — it authenticates by an x-api-key /
// Authorization header parsed inline. So only the service is mocked here.
const getV1TemplateMeta = vi.fn();
vi.mock('@/server/services/report-template.service', () => ({
  getV1TemplateMeta: (...a: unknown[]) => getV1TemplateMeta(...a),
}));

const SLUG = 'monthly-report';
const params = Promise.resolve({ slug: SLUG });
async function callGet(headers: Record<string, string> = {}): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/reports/v1/${SLUG}/meta`, { headers }), { params });
}

describe('GET /api/reports/v1/[slug]/meta', () => {
  beforeEach(() => {
    getV1TemplateMeta.mockReset();
  });

  it('returns the template meta for a valid x-api-key (200)', async () => {
    getV1TemplateMeta.mockResolvedValue({ slug: SLUG, fields: [] });
    const res = await callGet({ 'x-api-key': 'secret-key' });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ slug: SLUG, fields: [] });
    expect(getV1TemplateMeta).toHaveBeenCalledWith('secret-key', SLUG);
  });

  it('strips the Bearer prefix from the Authorization header', async () => {
    getV1TemplateMeta.mockResolvedValue({ slug: SLUG });
    await callGet({ authorization: 'Bearer abc123' });
    expect(getV1TemplateMeta).toHaveBeenCalledWith('abc123', SLUG);
  });

  it('returns 401 when no API key is provided', async () => {
    const res = await callGet();
    expect(res.status).toBe(401);
    expect(getV1TemplateMeta).not.toHaveBeenCalled();
  });

  it('maps a service NotFoundError to 404', async () => {
    const { NotFoundError } = await import('@/server/http/errors');
    getV1TemplateMeta.mockRejectedValueOnce(new NotFoundError('template'));
    expect((await callGet({ 'x-api-key': 'k' })).status).toBe(404);
  });
});
