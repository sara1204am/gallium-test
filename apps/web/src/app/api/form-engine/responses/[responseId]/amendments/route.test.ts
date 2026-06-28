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

const amendResponse = vi.fn();
const listAmendments = vi.fn();
vi.mock('@/server/services/form-engine/amend.service', () => ({
  amendResponse: (...a: unknown[]) => amendResponse(...a),
  listAmendments: (...a: unknown[]) => listAmendments(...a),
}));

const ID = 'resp-1';
const params = Promise.resolve({ responseId: ID });
async function callGet(): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/form-engine/responses/${ID}/amendments`), { params });
}
async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest(`http://localhost/api/form-engine/responses/${ID}/amendments`, {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params });
}

describe('GET/POST /api/form-engine/responses/[responseId]/amendments', () => {
  beforeEach(() => {
    amendResponse.mockReset().mockResolvedValue(undefined);
    listAmendments.mockReset();
  });

  it('GET lists amendments (200)', async () => {
    listAmendments.mockResolvedValue([{ id: 'a1' }]);
    const res = await callGet();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual([{ id: 'a1' }]);
  });

  it('POST creates an amendment (201)', async () => {
    amendResponse.mockResolvedValue({ id: 'a2' });
    const res = await callPost({ newValues: { field: 'x' }, reason: 'typo' });
    expect(res.status).toBe(201);
    expect(amendResponse).toHaveBeenCalledWith(mockCtx, ID, { newValues: { field: 'x' }, reason: 'typo' });
  });

  it('POST rejects a missing newValues with 400', async () => {
    const res = await callPost({ reason: 'no values' });
    expect(res.status).toBe(400);
    expect(amendResponse).not.toHaveBeenCalled();
  });

  it('POST maps a service ForbiddenError to 403', async () => {
    const { ForbiddenError } = await import('@/server/http/errors');
    amendResponse.mockRejectedValue(new ForbiddenError('amend_denied'));
    expect((await callPost({ newValues: {} })).status).toBe(403);
  });
});
