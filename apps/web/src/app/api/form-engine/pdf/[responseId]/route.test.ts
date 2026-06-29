import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import type { RequestContext } from '@/server/http/context';

const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const responseFindUnique = vi.fn();
const wbFindUnique = vi.fn();
const mockCtx = {
  requestId: 'test-request-id', ip: '127.0.0.1',
  user: { id: 'user-1', roles: ['admin'] },
  prisma: {
    form_response: { findUnique: (...a: unknown[]) => responseFindUnique(...a) },
    fe_workbench_form: { findUnique: (...a: unknown[]) => wbFindUnique(...a) },
  },
  redis: {}, logger: mockLogger,
} as unknown as RequestContext;

vi.mock('@/server/http/context', () => ({
  buildContext: vi.fn(() => mockCtx),
  extractIp: vi.fn(() => '127.0.0.1'),
}));

vi.mock('@/server/http/with-auth', () => {
  const requireAuth = vi.fn().mockResolvedValue({
    sub: 'user-1', email: 'staff@example.com', roles: ['admin'], officeIds: ['office-1'],
  });
  // biome-ignore lint/suspicious/noExplicitAny: test harness passthrough.
  const withAuth = (handler: any) => async (req: any, routeCtx?: any) => {
    const { fromHttpError } = await import('@/server/http/response');
    const { HttpError, ValidationError } = await import('@/server/http/errors');
    const { ZodError } = await import('zod');
    try {
      const claims = await requireAuth(req);
      const params = routeCtx?.params ? await routeCtx.params : {};
      return await handler({ req, ctx: mockCtx, claims, params });
    } catch (e) {
      if (e instanceof ZodError) return fromHttpError(new ValidationError(e.flatten()));
      if (e instanceof HttpError) return fromHttpError(e);
      return Response.json({ error: { code: 'internal' } }, { status: 500 });
    }
  };
  return { requireAuth, withAuth };
});

const enforce = vi.fn();
vi.mock('@/server/auth/acl', () => ({ enforce: (...a: unknown[]) => enforce(...a) }));

const renderToBuffer = vi.fn();
vi.mock('@react-pdf/renderer', () => ({ renderToBuffer: (...a: unknown[]) => renderToBuffer(...a) }));
vi.mock('@/components/forms/pdf/FormResponsePdf', () => ({ FormResponsePdf: () => null }));

const RESP_ID = 'resp-1';
function dbResponse() {
  return {
    id: RESP_ID, formDefinitionId: 'fd-1', values: { a: 1 }, schemaVersion: 2,
    recordId: 'rec-1', recordModel: 'beneficiary', submittedAt: new Date('2026-01-02T03:04:00Z'),
    formDefinition: { id: 'fd-1', slug: 'my-form', name: 'My Form', fields: [] },
  };
}

async function callGet(format?: string): Promise<Response> {
  const { GET } = await import('./route');
  const url = `http://localhost/api/form-engine/pdf/${RESP_ID}${format ? `?format=${format}` : ''}`;
  return GET(new NextRequest(url), { params: Promise.resolve({ responseId: RESP_ID }) });
}

describe('GET /api/form-engine/pdf/[responseId]', () => {
  beforeEach(() => {
    responseFindUnique.mockReset().mockResolvedValue(dbResponse());
    wbFindUnique.mockReset().mockResolvedValue({ pdfSettings: null });
    enforce.mockReset().mockResolvedValue(true);
    renderToBuffer.mockReset().mockResolvedValue(Buffer.from('PDFDATA'));
  });

  it('?format=json returns the payload (200, no PDF render)', async () => {
    const res = await callGet('json');
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ response: { id: RESP_ID, formSlug: 'my-form', values: { a: 1 } } });
    expect(renderToBuffer).not.toHaveBeenCalled();
  });

  it('default renders a PDF (200, application/pdf)', async () => {
    const res = await callGet();
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('application/pdf');
    expect(renderToBuffer).toHaveBeenCalled();
    expect((await res.arrayBuffer()).byteLength).toBeGreaterThan(0);
  });

  it('maps a missing response to 404', async () => {
    responseFindUnique.mockResolvedValue(null);
    expect((await callGet('json')).status).toBe(404);
  });

  it('returns 403 when form-read Casbin denies', async () => {
    enforce.mockResolvedValue(false);
    expect((await callGet('json')).status).toBe(403);
  });

  it('rejects an invalid format query with 400', async () => {
    expect((await callGet('xml')).status).toBe(400);
  });
});
