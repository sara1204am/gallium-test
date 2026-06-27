import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import type { RequestContext } from '@/server/http/context';

const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const findManyAudit = vi.fn();
const findManyUser = vi.fn();
const mockCtx = {
  requestId: 'test-request-id', ip: '127.0.0.1', logger: mockLogger, redis: {},
  prisma: {
    entity_audit_log: { findMany: (...a: unknown[]) => findManyAudit(...a) },
    user: { findMany: (...a: unknown[]) => findManyUser(...a) },
  },
} as unknown as RequestContext;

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

const ID = 'office-9';
const params = Promise.resolve({ id: ID });

async function callGet(url = `http://localhost/api/admin/offices/${ID}/history`): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(url), { params });
}

describe('GET /api/admin/offices/[id]/history', () => {
  beforeEach(() => {
    enforce.mockReset().mockResolvedValue(true);
    findManyAudit.mockReset().mockResolvedValue([]);
    findManyUser.mockReset().mockResolvedValue([]);
  });

  it('returns rows + nextCursor (200), querying scoped by office id', async () => {
    findManyAudit.mockResolvedValue([{ id: 'log-1', userId: 'user-1', model: 'office', entityId: ID }]);
    findManyUser.mockResolvedValue([{ id: 'user-1', firstName: 'Jane', lastName: 'Doe', username: 'jd', email: 'j@e.com' }]);
    const res = await callGet();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.rows[0].userName).toBe('Jane Doe');
    expect(body.nextCursor).toBeNull();
    expect(findManyAudit).toHaveBeenCalledWith(
      expect.objectContaining({ where: { model: 'office', entityId: ID } }),
    );
  });

  it('sets nextCursor when there is a further page (hasMore)', async () => {
    // limit defaults to 50 → service fetches limit+1; emulate 51 rows so hasMore.
    const rows = Array.from({ length: 51 }, (_, i) => ({ id: `log-${i}`, userId: null }));
    findManyAudit.mockResolvedValue(rows);
    const body = await (await callGet()).json();
    expect(body.rows).toHaveLength(50);
    expect(body.nextCursor).toBe('log-49');
  });

  it('→ 403 when ACL denies office read', async () => {
    enforce.mockResolvedValue(false);
    expect((await callGet()).status).toBe(403);
    expect(findManyAudit).not.toHaveBeenCalled();
  });
});
