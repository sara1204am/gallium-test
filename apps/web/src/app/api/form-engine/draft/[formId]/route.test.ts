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

const saveDraft = vi.fn();
const getDraft = vi.fn();
vi.mock('@/server/services/form-engine/draft.service', () => ({
  saveDraft: (...a: unknown[]) => saveDraft(...a),
  getDraft: (...a: unknown[]) => getDraft(...a),
}));

const ID = 'form-1';
const params = Promise.resolve({ formId: ID });
async function callPatch(body: unknown): Promise<Response> {
  const { PATCH } = await import('./route');
  const req = new NextRequest(`http://localhost/api/form-engine/draft/${ID}`, {
    method: 'PATCH', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return PATCH(req, { params });
}
async function callGet(): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/form-engine/draft/${ID}`), { params });
}

describe('GET/PATCH /api/form-engine/draft/[formId]', () => {
  beforeEach(() => {
    saveDraft.mockReset();
    getDraft.mockReset();
  });

  it('PATCH autosaves the draft (200)', async () => {
    saveDraft.mockResolvedValue({ id: 'd1', savedAt: '2026-01-01' });
    const res = await callPatch({ values: { a: 1 } });
    expect(res.status).toBe(200);
    expect(saveDraft).toHaveBeenCalledWith(mockCtx, 'user-1', expect.objectContaining({ formId: ID }));
  });

  it('PATCH rejects an unknown field (.strict) with 400', async () => {
    const res = await callPatch({ values: {}, bogus: 1 });
    expect(res.status).toBe(400);
    expect(saveDraft).not.toHaveBeenCalled();
  });

  it('GET returns the saved draft (200)', async () => {
    getDraft.mockResolvedValue({ id: 'd1', values: { a: 1 }, savedAt: '2026-01-01' });
    const res = await callGet();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ id: 'd1', values: { a: 1 }, savedAt: '2026-01-01' });
  });

  it('GET returns an empty placeholder when no draft exists', async () => {
    getDraft.mockResolvedValue(null);
    const res = await callGet();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ id: null, values: null, savedAt: null });
  });
});
