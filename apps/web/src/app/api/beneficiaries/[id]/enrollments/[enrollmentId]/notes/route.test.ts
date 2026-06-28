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
  // biome-ignore lint/suspicious/noExplicitAny: test harness passthrough.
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

const listNotesByEnrollmentService = vi.fn();
const createNoteService = vi.fn();
vi.mock('@/server/services/enrollment-note.service', () => ({
  listNotesByEnrollmentService: (...a: unknown[]) => listNotesByEnrollmentService(...a),
  createNoteService: (...a: unknown[]) => createNoteService(...a),
}));

const BID = 'ben-1';
const EID = 'enr-1';
const params = Promise.resolve({ id: BID, enrollmentId: EID });

async function callGet(): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/beneficiaries/${BID}/enrollments/${EID}/notes`), { params });
}
async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest(`http://localhost/api/beneficiaries/${BID}/enrollments/${EID}/notes`, {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params });
}

describe('GET/POST /api/beneficiaries/[id]/enrollments/[enrollmentId]/notes', () => {
  beforeEach(() => {
    listNotesByEnrollmentService.mockReset();
    createNoteService.mockReset();
  });

  it('GET lists notes (200) scoped to both ids', async () => {
    listNotesByEnrollmentService.mockResolvedValue([{ id: 'n1' }]);
    const res = await callGet();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ rows: [{ id: 'n1' }] });
    expect(listNotesByEnrollmentService).toHaveBeenCalledWith(mockCtx, BID, EID);
  });

  it('POST creates a note (201) passing only the body string', async () => {
    createNoteService.mockResolvedValue({ id: 'n1' });
    const res = await callPost({ body: 'hello' });
    expect(res.status).toBe(201);
    expect(createNoteService).toHaveBeenCalledWith(mockCtx, BID, EID, 'hello');
  });

  it('POST rejects an empty body with 400', async () => {
    const res = await callPost({ body: '' });
    expect(res.status).toBe(400);
    expect(createNoteService).not.toHaveBeenCalled();
  });

  it('POST maps a thrown NotFoundError to 404', async () => {
    const { NotFoundError } = await import('@/server/http/errors');
    createNoteService.mockRejectedValue(new NotFoundError('enrollment'));
    expect((await callPost({ body: 'hi' })).status).toBe(404);
  });
});
