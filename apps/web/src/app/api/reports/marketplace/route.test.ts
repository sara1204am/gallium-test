import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const mockCtx = { requestId: 'r', ip: '127.0.0.1', prisma: {}, redis: {}, user: { id: 'user-1' }, logger: mockLogger };

vi.mock('@/server/http/context', () => ({ buildContext: vi.fn(() => mockCtx), extractIp: vi.fn(() => '127.0.0.1') }));
vi.mock('@/server/http/with-auth', () => {
  const claims = { sub: 'user-1', email: 'staff@example.com', roles: ['admin'], officeIds: ['o1'] };
  // biome-ignore lint/suspicious/noExplicitAny: test passthrough.
  const withAuth = (handler: any) => async (req: any, routeCtx?: any) => {
    const { fromHttpError } = await import('@/server/http/response');
    const { HttpError, ValidationError } = await import('@/server/http/errors');
    const { ZodError } = await import('zod');
    try {
      const params = routeCtx?.params ? await routeCtx.params : {};
      return await handler({ req, ctx: mockCtx, claims, params });
    } catch (e) {
      if (e instanceof ZodError) return fromHttpError(new ValidationError(e.flatten()));
      if (e instanceof HttpError) return fromHttpError(e);
      return Response.json({ error: { code: 'internal' } }, { status: 500 });
    }
  };
  return { withAuth };
});

const listPublishedTemplates = vi.fn();
const publishReportTemplate = vi.fn();
const getReportTemplateCategories = vi.fn();
vi.mock('@/server/services/report-marketplace.service', () => ({
  listPublishedTemplates: (...a: unknown[]) => listPublishedTemplates(...a),
  publishReportTemplate: (...a: unknown[]) => publishReportTemplate(...a),
  getReportTemplateCategories: (...a: unknown[]) => getReportTemplateCategories(...a),
}));

async function callGet(qs = ''): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/reports/marketplace${qs}`), { params: Promise.resolve({}) });
}
async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest('http://localhost/api/reports/marketplace', {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params: Promise.resolve({}) });
}

describe('GET/POST /api/reports/marketplace', () => {
  beforeEach(() => {
    listPublishedTemplates.mockReset().mockResolvedValue({ items: [], nextCursor: null });
    publishReportTemplate.mockReset();
    getReportTemplateCategories.mockReset().mockResolvedValue(['general']);
  });

  it('GET lists templates + categories (200)', async () => {
    const res = await callGet('?limit=10');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ items: [], nextCursor: null, categories: ['general'] });
  });

  it('GET rejects an out-of-range limit with 400', async () => {
    const res = await callGet('?limit=999');
    expect(res.status).toBe(400);
    expect(listPublishedTemplates).not.toHaveBeenCalled();
  });

  it('POST publishes a template (200)', async () => {
    publishReportTemplate.mockResolvedValue({ ok: true });
    const res = await callPost({ templateId: '11111111-1111-1111-1111-111111111111' });
    expect(res.status).toBe(200);
    expect(publishReportTemplate).toHaveBeenCalled();
  });

  it('POST rejects a non-uuid templateId with 400', async () => {
    const res = await callPost({ templateId: 'nope' });
    expect(res.status).toBe(400);
    expect(publishReportTemplate).not.toHaveBeenCalled();
  });
});
