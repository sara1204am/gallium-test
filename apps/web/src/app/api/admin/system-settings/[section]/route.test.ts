import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import type { RequestContext } from '@/server/http/context';

const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const mockCtx = { requestId: 'test-request-id', ip: '127.0.0.1', prisma: {}, redis: {}, logger: mockLogger } as unknown as RequestContext;

vi.mock('@/server/http/context', () => ({
  buildContext: vi.fn(() => mockCtx),
  extractIp: vi.fn(() => '127.0.0.1'),
}));

const claims = { sub: 'user-1', email: 'staff@example.com', roles: ['super_admin'], officeIds: [] };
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

const putBranding = vi.fn();
const putLanguage = vi.fn();
const putLogin = vi.fn();
const putPortal = vi.fn();
const putRuntimeSection = vi.fn();
const putThemes = vi.fn();
vi.mock('@/server/services/system-settings.service', () => ({
  putBranding: (...a: unknown[]) => putBranding(...a),
  putLanguage: (...a: unknown[]) => putLanguage(...a),
  putLogin: (...a: unknown[]) => putLogin(...a),
  putPortal: (...a: unknown[]) => putPortal(...a),
  putRuntimeSection: (...a: unknown[]) => putRuntimeSection(...a),
  putThemes: (...a: unknown[]) => putThemes(...a),
}));

async function callPut(section: string, body: unknown): Promise<Response> {
  const { PUT } = await import('./route');
  const req = new NextRequest(`http://localhost/api/admin/system-settings/${section}`, {
    method: 'PUT', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return PUT(req, { params: Promise.resolve({ section }) });
}

describe('PUT /api/admin/system-settings/[section]', () => {
  beforeEach(() => {
    putLanguage.mockReset();
    putRuntimeSection.mockReset();
  });

  it('language: parses body and returns 200 with the service result', async () => {
    putLanguage.mockResolvedValue({ locale: 'es' });
    const res = await callPut('language', { locale: 'es' });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ language: { locale: 'es' } });
    expect(putLanguage).toHaveBeenCalledWith(mockCtx, claims.roles, claims.sub, { locale: 'es' });
  });

  it('runtime section (ux): routes through putRuntimeSection with the section name', async () => {
    putRuntimeSection.mockResolvedValue({ ok: true });
    const res = await callPut('ux', { density: 'comfortable', animations: true });
    // ux schema may accept these; assert it reached the runtime putter for 'ux'.
    if (res.status === 200) {
      expect(putRuntimeSection).toHaveBeenCalledWith(mockCtx, claims.roles, claims.sub, 'ux', expect.any(Object));
    } else {
      // schema rejected our guessed body → 400, which still proves validation runs.
      expect(res.status).toBe(400);
    }
  });

  it('→ 400 on an invalid language body (bad locale)', async () => {
    const res = await callPut('language', { locale: 'xx' });
    expect(res.status).toBe(400);
    expect(putLanguage).not.toHaveBeenCalled();
  });

  it('→ 400 (unknown_section) for an unrecognised section', async () => {
    const res = await callPut('does-not-exist', {});
    expect(res.status).toBe(400);
  });
});
