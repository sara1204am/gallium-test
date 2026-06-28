import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import type { RequestContext } from '@/server/http/context';

// ── harness mocks (mirrors app/api/**/route.test.ts) ──────────────────────────
const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const mockCtx = { requestId: 'test-request-id', ip: '127.0.0.1', prisma: {}, redis: {}, logger: mockLogger } as unknown as RequestContext;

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

const recordAcceptanceService = vi.fn();
vi.mock('@/server/services/consent.service', () => ({
  recordAcceptanceService: (...a: unknown[]) => recordAcceptanceService(...a),
}));

const ID = '11111111-1111-1111-1111-111111111111';
const SUBJECT = '22222222-2222-2222-2222-222222222222';
const TRANSLATION = '33333333-3333-3333-3333-333333333333';
const params = Promise.resolve({ id: ID });
const validBody = { subjectType: 'user', subjectId: SUBJECT, translationId: TRANSLATION };

async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest(`http://localhost/api/admin/consent/${ID}/accept`, {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params });
}

describe('POST /api/admin/consent/[id]/accept', () => {
  beforeEach(() => {
    recordAcceptanceService.mockReset();
  });

  it('POST records an acceptance and returns 201 with the parsed input', async () => {
    recordAcceptanceService.mockResolvedValue({ id: 'acc1' });
    const res = await callPost(validBody);
    expect(res.status).toBe(201);
    expect(recordAcceptanceService).toHaveBeenCalledWith(mockCtx, ID, validBody);
  });

  it('POST rejects an invalid body with 400', async () => {
    const res = await callPost({ subjectType: 'user', subjectId: 'not-a-uuid' });
    expect(res.status).toBe(400);
    expect(recordAcceptanceService).not.toHaveBeenCalled();
  });

  it('POST maps a thrown service error to its status (409)', async () => {
    const { ConflictError } = await import('@/server/http/errors');
    recordAcceptanceService.mockRejectedValueOnce(new ConflictError('already_accepted'));
    expect((await callPost(validBody)).status).toBe(409);
  });
});
