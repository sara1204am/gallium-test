import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

// ── harness mocks (mirrors app/api/**/route.test.ts) ──────────────────────────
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

const getContact = vi.fn();
vi.mock('@/server/services/address-book.service', () => ({
  getContact: (...a: unknown[]) => getContact(...a),
}));

// vcard helpers are pure; stub to keep the unit focused on the QR payload path.
vi.mock('@/lib/vcard', () => ({
  serialiseVCard: () => 'BEGIN:VCARD\nEND:VCARD',
  coerceVCardEmails: () => [],
  coerceVCardPhones: () => [],
}));

vi.mock('qrcode', () => ({
  default: { toBuffer: vi.fn(async () => Buffer.from('png-bytes')) },
}));

const ID = '11111111-1111-1111-1111-111111111111';
const params = Promise.resolve({ id: ID });

async function callGet(): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/address-book/${ID}/qrcode`), { params });
}

describe('GET /api/address-book/[id]/qrcode', () => {
  beforeEach(() => {
    getContact.mockReset();
  });

  it('returns a PNG image (200) for an accessible contact', async () => {
    getContact.mockResolvedValue({ id: ID, firstName: 'Ada', lastName: 'Lovelace' });
    const res = await callGet();
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('image/png');
    expect(getContact).toHaveBeenCalledWith(mockCtx, ['admin'], ID);
  });

  it('maps a service NotFoundError to 404', async () => {
    const { NotFoundError } = await import('@/server/http/errors');
    getContact.mockRejectedValue(new NotFoundError('contact'));
    expect((await callGet()).status).toBe(404);
  });
});
