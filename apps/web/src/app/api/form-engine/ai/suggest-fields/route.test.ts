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

// gateFeAi bundles Casbin + capability flag + rate-limit; mock it at the helper boundary.
const gateFeAi = vi.fn();
vi.mock('../_helpers/fe-ai-gate', () => ({ gateFeAi: (...a: unknown[]) => gateFeAi(...a) }));

const suggestCommonFields = vi.fn();
vi.mock('@/server/services/form-engine/ai.service', () => ({
  suggestCommonFields: (...a: unknown[]) => suggestCommonFields(...a),
}));

async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest('http://localhost/api/form-engine/ai/suggest-fields', {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params: Promise.resolve({}) });
}

describe('POST /api/form-engine/ai/suggest-fields', () => {
  beforeEach(() => {
    gateFeAi.mockReset().mockResolvedValue(undefined);
    suggestCommonFields.mockReset();
  });

  it('returns AI suggestions (200)', async () => {
    suggestCommonFields.mockResolvedValue({ suggestedCommonFields: [{ key: 'dob' }] });
    const res = await callPost({ formFields: [], title: 'Intake' });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ suggestedCommonFields: [{ key: 'dob' }] });
  });

  it('rejects an invalid body (too many languages) with 400', async () => {
    const res = await callPost({ formFields: [], languages: [] });
    expect(res.status).toBe(400);
    expect(suggestCommonFields).not.toHaveBeenCalled();
  });

  it('maps a gate ForbiddenError (capability off / Casbin) to 403', async () => {
    const { ForbiddenError } = await import('@/server/http/errors');
    gateFeAi.mockRejectedValue(new ForbiddenError('ai_feature_disabled'));
    expect((await callPost({ formFields: [] })).status).toBe(403);
    expect(suggestCommonFields).not.toHaveBeenCalled();
  });
});
