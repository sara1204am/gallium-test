import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import type { RequestContext } from '@/server/http/context';

// ── prisma stub (GET lists configs directly) ─────────────────────────────────
const findMany = vi.fn();
const mockPrisma = {
  form_profile_config: { findMany: (...a: unknown[]) => findMany(...a) },
};

const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const mockCtx = { requestId: 'test-request-id', ip: '127.0.0.1', prisma: mockPrisma, redis: {}, logger: mockLogger } as unknown as RequestContext;

vi.mock('@/server/http/context', () => ({
  buildContext: vi.fn(() => mockCtx),
  extractIp: vi.fn(() => '127.0.0.1'),
}));

vi.mock('@/server/http/with-auth', () => {
  const requireAuth = vi.fn().mockResolvedValue({
    sub: 'user-1', email: 'staff@example.com', roles: ['admin'], officeIds: ['office-1'],
  });
  // biome-ignore lint/suspicious/noExplicitAny: test harness passthrough mirroring the wrapper's generic signature.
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

vi.mock('@/server/auth/acl', () => ({ enforce: vi.fn().mockResolvedValue(true) }));

const upsertProfileConfig = vi.fn();
vi.mock('@/server/services/form-engine/profile-config.service', () => ({
  upsertProfileConfig: (...a: unknown[]) => upsertProfileConfig(...a),
}));

const FORM_ID = 'form-1';
const params = Promise.resolve({ formId: FORM_ID });

async function callGet(): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/form-engine/workbench-forms/${FORM_ID}/profile-configs`), { params });
}
async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest(`http://localhost/api/form-engine/workbench-forms/${FORM_ID}/profile-configs`, {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params });
}

const validBody = {
  scopeType: 'role' as const,
  scopeId: 'editor',
  priority: 10,
  fieldOverrides: { age: { visible: false } },
};

describe('GET/POST /api/form-engine/workbench-forms/[formId]/profile-configs', () => {
  beforeEach(() => {
    findMany.mockReset();
    upsertProfileConfig.mockReset();
  });

  it('GET lists configs (200) ordered by priority', async () => {
    findMany.mockResolvedValue([{ id: 'pc-1' }]);
    const res = await callGet();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ configs: [{ id: 'pc-1' }] });
    expect(findMany).toHaveBeenCalledWith({
      where: { formDefinitionId: FORM_ID },
      orderBy: { priority: 'desc' },
    });
  });

  it('POST upserts a config and returns 201 with parsed input', async () => {
    upsertProfileConfig.mockResolvedValue({ id: 'pc-1', scopeType: 'role' });
    const res = await callPost(validBody);
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ id: 'pc-1', scopeType: 'role' });
    expect(upsertProfileConfig).toHaveBeenCalledWith(mockCtx, FORM_ID, expect.objectContaining({ scopeType: 'role', scopeId: 'editor' }));
  });

  it('POST rejects an invalid scopeType with 400', async () => {
    const res = await callPost({ ...validBody, scopeType: 'galaxy' });
    expect(res.status).toBe(400);
    expect(upsertProfileConfig).not.toHaveBeenCalled();
  });

  it('POST rejects an override with an unknown nested key (.strict) with 400', async () => {
    const res = await callPost({ ...validBody, fieldOverrides: { age: { bogus: true } } });
    expect(res.status).toBe(400);
    expect(upsertProfileConfig).not.toHaveBeenCalled();
  });

  it('POST maps a service ForbiddenError to 403', async () => {
    const { ForbiddenError } = await import('@/server/http/errors');
    upsertProfileConfig.mockRejectedValue(new ForbiddenError('profile_config_denied'));
    expect((await callPost(validBody)).status).toBe(403);
  });
});
