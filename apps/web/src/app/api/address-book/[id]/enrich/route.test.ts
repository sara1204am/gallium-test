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

const getContact = vi.fn();
vi.mock('@/server/services/address-book.service', () => ({ getContact: (...a: unknown[]) => getContact(...a) }));
const add = vi.fn();
vi.mock('@/server/queues/contact-enrich.queue', () => ({ contactEnrichQueue: { add: (...a: unknown[]) => add(...a) } }));

const ID = 'contact-1';
async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest(`http://localhost/api/address-book/${ID}/enrich`, {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params: Promise.resolve({ id: ID }) });
}

describe('POST /api/address-book/[id]/enrich', () => {
  beforeEach(() => {
    getContact.mockReset().mockResolvedValue({ id: ID, name: 'Ada' });
    add.mockReset().mockResolvedValue({ id: 'job-1' });
  });

  it('verifies the contact, enqueues the job, and returns 202 with jobId', async () => {
    const res = await callPost({ provider: 'clearbit' });
    expect(res.status).toBe(202);
    expect(await res.json()).toEqual({ jobId: 'job-1', contact: { id: ID, name: 'Ada' } });
    expect(getContact).toHaveBeenCalledWith(mockCtx, ['admin'], ID);
    expect(add).toHaveBeenCalledWith('run', { contactId: ID, provider: 'clearbit' });
  });

  it('defaults provider to hunter when omitted', async () => {
    await callPost({});
    expect(add).toHaveBeenCalledWith('run', { contactId: ID, provider: 'hunter' });
  });

  it('rejects an invalid provider with 400 (never enqueues)', async () => {
    const res = await callPost({ provider: 'bogus' });
    expect(res.status).toBe(400);
    expect(add).not.toHaveBeenCalled();
  });

  it('maps a contact NotFoundError to 404 (never enqueues)', async () => {
    const { NotFoundError } = await import('@/server/http/errors');
    getContact.mockRejectedValueOnce(new NotFoundError('contact'));
    expect((await callPost({})).status).toBe(404);
    expect(add).not.toHaveBeenCalled();
  });
});
