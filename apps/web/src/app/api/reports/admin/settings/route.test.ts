import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const mockCtx = { requestId: 'r', ip: '127.0.0.1', prisma: {}, redis: {}, user: { id: 'user-1' }, logger: mockLogger };

vi.mock('@/server/http/context', () => ({
  buildContext: vi.fn(() => mockCtx),
  extractIp: vi.fn(() => '127.0.0.1'),
}));
vi.mock('@/server/http/with-auth', () => {
  const claims = { sub: 'user-1', email: 'staff@example.com', roles: ['admin'], officeIds: ['o1'] };
  // biome-ignore lint/suspicious/noExplicitAny: test passthrough.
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

const requireReportSettingsAdmin = vi.fn();
vi.mock('@/server/services/report-acl.service', () => ({
  requireReportSettingsAdmin: (...a: unknown[]) => requireReportSettingsAdmin(...a),
}));
const getReportSettings = vi.fn();
vi.mock('@/server/reports/settings/get-settings', () => ({ getReportSettings: (...a: unknown[]) => getReportSettings(...a) }));
const updateReportSettings = vi.fn();
vi.mock('@/server/reports/settings/update-settings', () => ({ updateReportSettings: (...a: unknown[]) => updateReportSettings(...a) }));

const validPut = {
  pkiOrgName: 'Acme Org',
  pkiCountry: 'es',
  signerNameMode: 'open',
  defaultSignReason: 'because',
  cacheTtlSeconds: 60,
  jobTimeoutMs: 30_000,
  maxJobRetries: 2,
  retentionDays: 30,
};

async function callGet(): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest('http://localhost/api/reports/admin/settings'), { params: Promise.resolve({}) });
}
async function callPut(body: unknown): Promise<Response> {
  const { PUT } = await import('./route');
  const req = new NextRequest('http://localhost/api/reports/admin/settings', {
    method: 'PUT', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return PUT(req, { params: Promise.resolve({}) });
}

describe('GET/PUT /api/reports/admin/settings', () => {
  beforeEach(() => {
    requireReportSettingsAdmin.mockReset().mockResolvedValue(undefined);
    getReportSettings.mockReset();
    updateReportSettings.mockReset();
  });

  it('GET returns the settings (200)', async () => {
    getReportSettings.mockResolvedValue({ pkiOrgName: 'Acme Org' });
    const res = await callGet();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ pkiOrgName: 'Acme Org' });
  });

  it('GET maps a ForbiddenError from the ACL guard to 403', async () => {
    const { ForbiddenError } = await import('@/server/http/errors');
    requireReportSettingsAdmin.mockRejectedValue(new ForbiddenError('forbidden'));
    expect((await callGet()).status).toBe(403);
  });

  it('PUT applies a valid patch (200)', async () => {
    updateReportSettings.mockResolvedValue({ ...validPut, pkiCountry: 'ES' });
    const res = await callPut(validPut);
    expect(res.status).toBe(200);
    expect(updateReportSettings).toHaveBeenCalled();
  });

  it('PUT rejects an invalid body with 400 (route-level catch)', async () => {
    const res = await callPut({ pkiOrgName: 'x' });
    expect(res.status).toBe(400);
    expect(updateReportSettings).not.toHaveBeenCalled();
  });
});
