import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const mockCtx = { requestId: 'test-request-id', ip: '127.0.0.1', prisma: {}, redis: {}, logger: mockLogger };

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

const closeEnrollmentService = vi.fn();
const reenrollService = vi.fn();
const updateEnrollmentMetadataService = vi.fn();
vi.mock('@/server/services/center-enrollment.service', () => ({
  closeEnrollmentService: (...a: unknown[]) => closeEnrollmentService(...a),
  reenrollService: (...a: unknown[]) => reenrollService(...a),
  updateEnrollmentMetadataService: (...a: unknown[]) => updateEnrollmentMetadataService(...a),
}));

const ID = '11111111-1111-1111-1111-111111111111';
const EID = '33333333-3333-3333-3333-333333333333';
const params = Promise.resolve({ id: ID, enrollmentId: EID });

async function callPatch(body: unknown): Promise<Response> {
  const { PATCH } = await import('./route');
  const req = new NextRequest(`http://localhost/api/beneficiaries/${ID}/enrollments/${EID}`, {
    method: 'PATCH', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return PATCH(req, { params });
}

describe('PATCH /api/beneficiaries/[id]/enrollments/[enrollmentId]', () => {
  beforeEach(() => {
    closeEnrollmentService.mockReset().mockResolvedValue({ status: 'closed' });
    reenrollService.mockReset().mockResolvedValue({ status: 'active' });
    updateEnrollmentMetadataService.mockReset().mockResolvedValue({ ok: true });
  });

  it('close passes reason + closureReasonCode to the service (200)', async () => {
    const res = await callPatch({ action: 'close', reason: 'graduated', closureReasonCode: 'GRAD' });
    expect(res.status).toBe(200);
    expect(closeEnrollmentService).toHaveBeenCalledWith(mockCtx, ID, EID, 'graduated', 'GRAD');
  });

  it('reenroll calls reenrollService', async () => {
    const res = await callPatch({ action: 'reenroll' });
    expect(res.status).toBe(200);
    expect(reenrollService).toHaveBeenCalledWith(mockCtx, ID, EID);
  });

  it('update normalizes metadata nulls', async () => {
    const res = await callPatch({ action: 'update', notes: 'hi' });
    expect(res.status).toBe(200);
    expect(updateEnrollmentMetadataService).toHaveBeenCalledWith(mockCtx, ID, EID, { recommendedBy: null, notes: 'hi' });
  });

  it('rejects an unknown action with 400', async () => {
    const res = await callPatch({ action: 'nope' });
    expect(res.status).toBe(400);
    expect(closeEnrollmentService).not.toHaveBeenCalled();
  });

  it('maps a service NotFoundError to 404', async () => {
    const { NotFoundError } = await import('@/server/http/errors');
    reenrollService.mockRejectedValue(new NotFoundError('enrollment'));
    expect((await callPatch({ action: 'reenroll' })).status).toBe(404);
  });
});
