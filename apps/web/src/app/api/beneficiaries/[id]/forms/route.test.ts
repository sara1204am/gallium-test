import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import type { RequestContext } from '@/server/http/context';

const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const mockCtx = { requestId: 'test-request-id', ip: '127.0.0.1', prisma: {}, redis: {}, logger: mockLogger } as unknown as RequestContext;

vi.mock('@/server/http/context', () => ({
  buildContext: vi.fn(() => mockCtx),
  extractIp: vi.fn(() => '127.0.0.1'),
}));

const claims = { sub: 'user-1', email: 'staff@example.com', roles: ['admin'], officeIds: ['office-1'] };
vi.mock('@/server/http/with-auth', () => {
  // biome-ignore lint/suspicious/noExplicitAny: test harness passthrough.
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

const enforce = vi.fn();
vi.mock('@/server/auth/acl', () => ({ enforce: (...a: unknown[]) => enforce(...a) }));

const assignForm = vi.fn();
const listAssignableForms = vi.fn();
const listAssignmentsForBeneficiary = vi.fn();
vi.mock('@/server/services/beneficiary-form.service', () => ({
  assignForm: (...a: unknown[]) => assignForm(...a),
  listAssignableForms: (...a: unknown[]) => listAssignableForms(...a),
  listAssignmentsForBeneficiary: (...a: unknown[]) => listAssignmentsForBeneficiary(...a),
}));

const ID = '11111111-1111-1111-1111-111111111111';
const params = Promise.resolve({ id: ID });

async function callGet(): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/beneficiaries/${ID}/forms`), { params });
}
async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest(`http://localhost/api/beneficiaries/${ID}/forms`, {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params });
}

describe('GET/POST /api/beneficiaries/[id]/forms', () => {
  beforeEach(() => {
    enforce.mockReset().mockResolvedValue(true);
    assignForm.mockReset();
    listAssignableForms.mockReset();
    listAssignmentsForBeneficiary.mockReset();
  });

  it('GET returns assignments + assignable forms (200)', async () => {
    listAssignmentsForBeneficiary.mockResolvedValue([{ id: 'a1' }]);
    listAssignableForms.mockResolvedValue([{ id: 'f1' }]);
    const res = await callGet();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ items: [{ id: 'a1' }], assignable: [{ id: 'f1' }] });
    expect(listAssignmentsForBeneficiary).toHaveBeenCalledWith(mockCtx, ID);
  });

  it('GET → 403 when ACL denies read', async () => {
    enforce.mockResolvedValue(false);
    expect((await callGet()).status).toBe(403);
    expect(listAssignmentsForBeneficiary).not.toHaveBeenCalled();
  });

  it('POST assigns a form and returns 201', async () => {
    assignForm.mockResolvedValue({ id: 'asg-1' });
    const res = await callPost({ formDefinitionId: 'fd-1' });
    expect(res.status).toBe(201);
    expect(assignForm).toHaveBeenCalledWith(mockCtx, claims.sub, {
      beneficiaryId: ID, formDefinitionId: 'fd-1', dueAt: null, note: null,
    });
  });

  it('POST → 400 on unknown field (.strict)', async () => {
    const res = await callPost({ formDefinitionId: 'fd-1', bogus: 1 });
    expect(res.status).toBe(400);
    expect(assignForm).not.toHaveBeenCalled();
  });

  it('POST → 403 when ACL denies update', async () => {
    enforce.mockResolvedValue(false);
    expect((await callPost({ formDefinitionId: 'fd-1' })).status).toBe(403);
    expect(assignForm).not.toHaveBeenCalled();
  });
});
