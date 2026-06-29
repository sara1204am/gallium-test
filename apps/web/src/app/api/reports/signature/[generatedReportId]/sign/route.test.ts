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
      const params = routeCtx?.params ?? Promise.resolve({});
      return await handler({ req, ctx: mockCtx, claims, params });
    } catch (e) {
      if (e instanceof ZodError) return fromHttpError(new ValidationError(e.flatten()));
      if (e instanceof HttpError) return fromHttpError(e);
      return Response.json({ error: { code: 'internal' } }, { status: 500 });
    }
  };
  return { withAuth };
});

const signReport = vi.fn();
vi.mock('@/server/reports/signature/sign-report', () => ({ signReport: (...a: unknown[]) => signReport(...a) }));

const ID = 'gr-1';
const params = Promise.resolve({ generatedReportId: ID });
const goodBody = {
  imageDataUrl: 'data:image/png;base64,AAAA',
  area: { x: 1, y: 2, w: 3, h: 4, page: 1 },
  mode: 'draw',
  signerName: 'Ada Lovelace',
};
async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest(`http://localhost/api/reports/signature/${ID}/sign`, {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params });
}

describe('POST /api/reports/signature/[generatedReportId]/sign', () => {
  // Reset WITH a benign resolved default: a vi.fn left "reset then rejected"
  // trips vitest 2.x unhandled-rejection tracking even when the route catches it.
  beforeEach(() => signReport.mockReset().mockResolvedValue(undefined));

  it('signs the report (200)', async () => {
    signReport.mockResolvedValue({ signed: true });
    const res = await callPost(goodBody);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ signed: true });
  });

  it('rejects an invalid body with 400 (route-level catch)', async () => {
    const res = await callPost({ ...goodBody, mode: 'nope' });
    expect(res.status).toBe(400);
    expect(signReport).not.toHaveBeenCalled();
  });

  it('maps a "forbidden" service error to 403', async () => {
    signReport.mockRejectedValueOnce(new Error('forbidden'));
    expect((await callPost(goodBody)).status).toBe(403);
  });

  it('maps a "report_not_found" service error to 404', async () => {
    signReport.mockRejectedValueOnce(new Error('report_not_found'));
    expect((await callPost(goodBody)).status).toBe(404);
  });
});
