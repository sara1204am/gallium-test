import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import type { RequestContext } from '@/server/http/context';

const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const mockCtx = {
  requestId: 'test-request-id', ip: '127.0.0.1', prisma: {}, redis: {}, logger: mockLogger,
} as unknown as RequestContext;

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

const enforce = vi.fn();
vi.mock('@/server/auth/acl', () => ({ enforce: (...a: unknown[]) => enforce(...a) }));

const discoverEntityFields = vi.fn();
const discoverImportableModelNames = vi.fn();
vi.mock('@/server/services/data-import-autodiscovery.service', () => ({
  discoverEntityFields: (...a: unknown[]) => discoverEntityFields(...a),
  discoverImportableModelNames: (...a: unknown[]) => discoverImportableModelNames(...a),
}));

vi.mock('@ga10/shared/schemas/import-registry', () => ({ IMPORT_PARENT_CHILD_PAIRS: [] }));

async function callGet(entityType: string, qs = ''): Promise<Response> {
  const { GET } = await import('./route');
  const req = new NextRequest(`http://localhost/api/admin/import/sample/${entityType}${qs}`);
  return GET(req, { params: Promise.resolve({ entityType }) });
}

describe('GET /api/admin/import/sample/[entityType]', () => {
  beforeEach(() => {
    enforce.mockReset().mockResolvedValue(true);
    discoverImportableModelNames.mockReset().mockReturnValue(['beneficiary']);
    discoverEntityFields.mockReset().mockReturnValue([
      { name: 'email', type: 'string' },
      { name: 'firstName', type: 'string' },
    ]);
  });

  it('returns a CSV attachment (200) for a supported entity', async () => {
    const res = await callGet('beneficiary');
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/csv');
    expect(res.headers.get('content-disposition')).toContain('beneficiary-sample.csv');
    const text = await res.text();
    expect(text.split('\n')[0]).toBe('email,firstName'); // header row
    expect(text.split('\n')).toHaveLength(4); // header + 3 sample rows
  });

  it('rejects an unsupported entity with 400', async () => {
    discoverImportableModelNames.mockReturnValue(['office']);
    const res = await callGet('beneficiary');
    expect(res.status).toBe(400);
  });

  it('rejects an unknown parent/child pair with 400', async () => {
    const res = await callGet('beneficiary', '?childEntityType=person_account');
    expect(res.status).toBe(400);
  });

  it('maps an ACL read denial to 403', async () => {
    enforce.mockResolvedValue(false);
    expect((await callGet('beneficiary')).status).toBe(403);
  });
});
