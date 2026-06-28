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

const listPresetsService = vi.fn();
const createPresetService = vi.fn();
const deletePresetService = vi.fn();
vi.mock('@/server/services/browser-preset.service', () => ({
  listPresetsService: (...a: unknown[]) => listPresetsService(...a),
  createPresetService: (...a: unknown[]) => createPresetService(...a),
  deletePresetService: (...a: unknown[]) => deletePresetService(...a),
}));

function callGet(qs: string): Promise<Response> {
  return import('./route').then(({ GET }) =>
    GET(new NextRequest(`http://localhost/api/browser-presets${qs}`), { params: Promise.resolve({}) }),
  );
}
function callPost(body: unknown): Promise<Response> {
  return import('./route').then(({ POST }) =>
    POST(new NextRequest('http://localhost/api/browser-presets', {
      method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
    }), { params: Promise.resolve({}) }),
  );
}
function callDelete(body: unknown): Promise<Response> {
  return import('./route').then(({ DELETE }) =>
    DELETE(new NextRequest('http://localhost/api/browser-presets', {
      method: 'DELETE', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
    }), { params: Promise.resolve({}) }),
  );
}

describe('/api/browser-presets', () => {
  beforeEach(() => {
    listPresetsService.mockReset();
    createPresetService.mockReset();
    deletePresetService.mockReset();
  });

  it('GET lists presets for the module (200)', async () => {
    listPresetsService.mockResolvedValue([{ id: 'p1' }]);
    const res = await callGet('?moduleId=beneficiaries');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual([{ id: 'p1' }]);
  });

  it('GET 400 when moduleId is missing', async () => {
    const res = await callGet('');
    expect(res.status).toBe(400);
    expect(listPresetsService).not.toHaveBeenCalled();
  });

  it('POST creates a preset (201)', async () => {
    createPresetService.mockResolvedValue({ id: 'p2' });
    const res = await callPost({ moduleId: 'beneficiaries', name: 'Mine' });
    expect(res.status).toBe(201);
  });

  it('POST 400 on invalid body', async () => {
    const res = await callPost({ name: 'Mine' });
    expect(res.status).toBe(400);
    expect(createPresetService).not.toHaveBeenCalled();
  });

  it('DELETE removes a preset (200)', async () => {
    deletePresetService.mockResolvedValue(undefined);
    const res = await callDelete({ id: 'p1' });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });

  it('DELETE maps a service NotFoundError to 404', async () => {
    const { NotFoundError } = await import('@/server/http/errors');
    deletePresetService.mockRejectedValue(new NotFoundError('preset'));
    expect((await callDelete({ id: 'p1' })).status).toBe(404);
  });
});
