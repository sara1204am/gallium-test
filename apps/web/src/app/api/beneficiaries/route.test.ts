import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

// ── harness mocks (mirrors app/api/**/route.test.ts) ──────────────────────────
const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const mockCtx = { requestId: 'test-request-id', ip: '127.0.0.1', prisma: {}, redis: {}, logger: mockLogger };

vi.mock('@/server/http/context', () => ({
  buildContext: vi.fn(() => mockCtx),
  extractIp: vi.fn(() => '127.0.0.1'),
}));

// withAuth passthrough mapping thrown typed errors like the real wrapper.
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

// The list GET is wrapped by the shared list-handler (tested in the toolkit).
// Stub it so importing ./route does not pull the real wrapper into this unit.
vi.mock('@/server/http/list-handler', () => ({
  withListHandler: () => async () => Response.json({ items: [] }),
}));

const createBeneficiaryService = vi.fn();
const listBeneficiariesService = vi.fn();
vi.mock('@/server/services/beneficiary.service', () => ({
  createBeneficiaryService: (...a: unknown[]) => createBeneficiaryService(...a),
  listBeneficiariesService: (...a: unknown[]) => listBeneficiariesService(...a),
}));

async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest('http://localhost/api/beneficiaries', {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params: Promise.resolve({}) });
}

const validBody = {
  firstName: 'Ada',
  lastName: 'Lovelace',
  email: 'ada@example.com',
  username: 'ada_lovelace',
  password: 'Str0ng!Passw0rd',
};

describe('POST /api/beneficiaries', () => {
  beforeEach(() => {
    createBeneficiaryService.mockReset();
  });

  it('creates a beneficiary and returns 201', async () => {
    createBeneficiaryService.mockResolvedValue({ id: 'ben-1', firstName: 'Ada' });
    const res = await callPost(validBody);
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ id: 'ben-1', firstName: 'Ada' });
    expect(createBeneficiaryService).toHaveBeenCalledWith(mockCtx, expect.objectContaining({ email: 'ada@example.com' }));
  });

  it('rejects an invalid body with 400 and never calls the service', async () => {
    const res = await callPost({ ...validBody, email: 'not-an-email' });
    expect(res.status).toBe(400);
    expect(createBeneficiaryService).not.toHaveBeenCalled();
  });

  it('rejects unknown fields (.strict) with 400', async () => {
    const res = await callPost({ ...validBody, role: 'admin' });
    expect(res.status).toBe(400);
    expect(createBeneficiaryService).not.toHaveBeenCalled();
  });

  it('maps a service ConflictError to 409', async () => {
    const { ConflictError } = await import('@/server/http/errors');
    createBeneficiaryService.mockRejectedValue(new ConflictError('email_taken'));
    const res = await callPost(validBody);
    expect(res.status).toBe(409);
  });
});
