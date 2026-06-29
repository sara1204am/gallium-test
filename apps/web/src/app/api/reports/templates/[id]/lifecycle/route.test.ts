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

const submitForReview = vi.fn();
const approveTemplate = vi.fn();
const rejectTemplate = vi.fn();
const deprecateTemplate = vi.fn();
const restoreTemplate = vi.fn();
vi.mock('@/server/services/report-marketplace.service', () => ({
  submitForReview: (...a: unknown[]) => submitForReview(...a),
  approveTemplate: (...a: unknown[]) => approveTemplate(...a),
  rejectTemplate: (...a: unknown[]) => rejectTemplate(...a),
  deprecateTemplate: (...a: unknown[]) => deprecateTemplate(...a),
  restoreTemplate: (...a: unknown[]) => restoreTemplate(...a),
}));

const ID = 'tpl-1';
const params = Promise.resolve({ id: ID });
async function callPatch(body: unknown): Promise<Response> {
  const { PATCH } = await import('./route');
  const req = new NextRequest(`http://localhost/api/reports/templates/${ID}/lifecycle`, {
    method: 'PATCH', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return PATCH(req, { params });
}

describe('PATCH /api/reports/templates/[id]/lifecycle', () => {
  beforeEach(() => {
    submitForReview.mockReset();
    approveTemplate.mockReset();
    rejectTemplate.mockReset();
    deprecateTemplate.mockReset().mockResolvedValue(undefined);
    restoreTemplate.mockReset();
  });

  it('dispatches "approve" to approveTemplate (200)', async () => {
    approveTemplate.mockResolvedValue({ id: ID, status: 'APPROVED' });
    const res = await callPatch({ action: 'approve' });
    expect(res.status).toBe(200);
    expect(approveTemplate).toHaveBeenCalledWith(ID, { userId: 'user-1', roles: ['admin'] });
  });

  it('dispatches "submit_review" to submitForReview (200)', async () => {
    submitForReview.mockResolvedValue({ id: ID, status: 'IN_REVIEW' });
    const res = await callPatch({ action: 'submit_review' });
    expect(res.status).toBe(200);
    expect(submitForReview).toHaveBeenCalled();
  });

  it('rejects an unknown action with 400', async () => {
    const res = await callPatch({ action: 'explode' });
    expect(res.status).toBe(400);
    expect(approveTemplate).not.toHaveBeenCalled();
  });

  it('maps a service ConflictError (bad transition) to 409', async () => {
    const { ConflictError } = await import('@/server/http/errors');
    deprecateTemplate.mockRejectedValue(new ConflictError('invalid_transition'));
    expect((await callPatch({ action: 'deprecate' })).status).toBe(409);
  });
});
