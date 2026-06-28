import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const mockCtx = { requestId: 'test-request-id', ip: '127.0.0.1', prisma: {}, redis: {}, logger: mockLogger };

vi.mock('@/server/http/context', () => ({
  buildContext: vi.fn(() => mockCtx),
  extractIp: vi.fn(() => '127.0.0.1'),
}));

const BENEF_ID = 'benef-1111';
const claims = { sub: BENEF_ID, beneficiaryId: BENEF_ID, email: 'b@example.com' };

vi.mock('@/server/http/with-portal-auth', () => {
  // biome-ignore lint/suspicious/noExplicitAny: test harness passthrough.
  const withPortalAuth = (handler: any) => async (req: any, routeCtx?: any) => {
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
  return { withPortalAuth };
});

const add = vi.fn();
vi.mock('@/server/queues/portal-data-export.queue', () => ({
  portalDataExportQueue: { add: (...a: unknown[]) => add(...a) },
}));

async function callPost(): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest('http://localhost/api/portal/account/data-export', { method: 'POST' });
  return POST(req, { params: Promise.resolve({}) });
}

describe('POST /api/portal/account/data-export', () => {
  beforeEach(() => add.mockReset());

  it('queues an export job scoped by beneficiaryId', async () => {
    add.mockResolvedValue(undefined);
    const res = await callPost();
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true });
    expect(add).toHaveBeenCalledWith('export', { beneficiaryId: BENEF_ID });
  });

  it('maps a thrown queue error to 500', async () => {
    add.mockRejectedValueOnce(new Error('redis down'));
    expect((await callPost()).status).toBe(500);
  });
});
