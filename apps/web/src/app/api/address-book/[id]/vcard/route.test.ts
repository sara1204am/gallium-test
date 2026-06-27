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

const getContact = vi.fn();
vi.mock('@/server/services/address-book.service', () => ({
  getContact: (...a: unknown[]) => getContact(...a),
}));

const ID = 'contact-1';
const params = Promise.resolve({ id: ID });

async function callGet(): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/address-book/${ID}/vcard`), { params });
}

describe('GET /api/address-book/[id]/vcard', () => {
  beforeEach(() => getContact.mockReset());

  it('returns a vCard attachment (200) for the scoped contact', async () => {
    getContact.mockResolvedValue({
      id: ID, firstName: 'Adá', lastName: 'Lovelace', organization: 'Org',
      address: null, notes: null, emails: null, email: 'ada@example.com',
      phones: null, phone: null, gravatarHash: null, latitude: null, longitude: null,
    });
    const res = await callGet();
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toContain('text/vcard');
    // diacritics stripped (NFKD) in the Content-Disposition filename.
    expect(res.headers.get('Content-Disposition')).toBe('attachment; filename="Ada_Lovelace.vcf"');
    expect(res.headers.get('Cache-Control')).toBe('private, no-store');
    expect(await res.text()).toContain('BEGIN:VCARD');
    expect(getContact).toHaveBeenCalledWith(mockCtx, claims.roles, ID);
  });

  it('maps a service NotFoundError to 404', async () => {
    const { NotFoundError } = await import('@/server/http/errors');
    getContact.mockRejectedValueOnce(new NotFoundError('contact'));
    expect((await callGet()).status).toBe(404);
  });

  it('maps a service ForbiddenError to 403 (office scope)', async () => {
    const { ForbiddenError } = await import('@/server/http/errors');
    getContact.mockRejectedValueOnce(new ForbiddenError('forbidden'));
    expect((await callGet()).status).toBe(403);
  });
});
