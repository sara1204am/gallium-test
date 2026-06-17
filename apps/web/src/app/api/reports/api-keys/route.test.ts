/**
 * Tests for /api/reports/api-keys — P1-3 enforcement of the `report:apikey`
 * admin tuple via the service-layer `requireApiKeyAdmin` helper. Replaces the
 * previously broken coarse `roles: ['role:admin']` gate (claims.roles are
 * unprefixed, so it never matched). A role WITHOUT the tuple → 403; WITH it →
 * allowed.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('@/server/http/with-auth', () => {
  const requireAuth = vi.fn().mockResolvedValue({ sub: 'u-admin', email: 'a@b.com', roles: ['admin'], officeIds: [] });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const withAuth = (handler: any) => async (req: any, routeCtx?: any) => {
    const { fromHttpError } = await import('@/server/http/response');
    const { HttpError, ValidationError } = await import('@/server/http/errors');
    const { ZodError } = await import('zod');
    try {
      const claims = await requireAuth(req);
      const params = routeCtx?.params ? await routeCtx.params : {};
      return await handler({ req, ctx: {}, claims, params });
    } catch (e) {
      if (e instanceof ZodError) return fromHttpError(new ValidationError(e.flatten()));
      if (e instanceof HttpError) return fromHttpError(e);
      return Response.json({ error: { code: 'internal' } }, { status: 500 });
    }
  };
  return { requireAuth, withAuth };
});

vi.mock('@/server/services/report-api-key.service', () => ({
  createApiKey: vi.fn(),
  listApiKeys: vi.fn(),
}));

vi.mock('@/server/services/report-acl.service', () => ({ requireApiKeyAdmin: vi.fn() }));

import { GET, POST } from './route';
import { createApiKey, listApiKeys } from '@/server/services/report-api-key.service';
import { requireApiKeyAdmin } from '@/server/services/report-acl.service';
import { ForbiddenError } from '@/server/http/errors';

const createMock = createApiKey as unknown as ReturnType<typeof vi.fn>;
const listMock = listApiKeys as unknown as ReturnType<typeof vi.fn>;
const requireMock = requireApiKeyAdmin as unknown as ReturnType<typeof vi.fn>;

function postReq(): NextRequest {
  return new NextRequest('http://localhost/api/reports/api-keys', {
    method: 'POST',
    body: JSON.stringify({ name: 'k', allowedSlugs: ['my-report'] }),
  });
}
function getReq(): NextRequest {
  return new NextRequest('http://localhost/api/reports/api-keys', { method: 'GET' });
}
const noParams = { params: Promise.resolve({}) };

beforeEach(() => {
  vi.clearAllMocks();
});

describe('api-keys — report:apikey enforcement', () => {
  it('GET returns 403 when the caller lacks report:apikey admin', async () => {
    requireMock.mockRejectedValue(new ForbiddenError('report:apikey:admin'));
    const res = await GET(getReq(), noParams);
    expect(res.status).toBe(403);
    expect(listMock).not.toHaveBeenCalled();
  });

  it('GET lists keys when the caller holds report:apikey admin', async () => {
    requireMock.mockResolvedValue(undefined);
    listMock.mockResolvedValue([]);
    const res = await GET(getReq(), noParams);
    expect(res.status).toBe(200);
    expect(requireMock).toHaveBeenCalledWith({ userId: 'u-admin', roles: ['admin'] });
    expect(listMock).toHaveBeenCalledOnce();
  });

  it('POST returns 403 when the caller lacks report:apikey admin', async () => {
    requireMock.mockRejectedValue(new ForbiddenError('report:apikey:admin'));
    const res = await POST(postReq(), noParams);
    expect(res.status).toBe(403);
    expect(createMock).not.toHaveBeenCalled();
  });

  it('POST creates a key when the caller holds report:apikey admin', async () => {
    requireMock.mockResolvedValue(undefined);
    createMock.mockResolvedValue({ id: 'k-1', fullKey: 'sk_x' });
    const res = await POST(postReq(), noParams);
    expect(res.status).toBe(201);
    expect(createMock).toHaveBeenCalledOnce();
  });
});
