import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import type { RequestContext } from '@/server/http/context';

const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const mockCtx = { requestId: 'test-request-id', ip: '127.0.0.1', prisma: {}, redis: {}, logger: mockLogger } as unknown as RequestContext;

vi.mock('@/server/http/context', () => ({
  buildContext: vi.fn(() => mockCtx),
  extractIp: vi.fn(() => '127.0.0.1'),
}));

vi.mock('@/server/http/with-auth', () => {
  // biome-ignore lint/suspicious/noExplicitAny: test harness passthrough mirroring the wrapper's generic signature.
  const withAuth = (handler: any) => async (req: any, routeCtx?: any) => {
    const { fromHttpError } = await import('@/server/http/response');
    const { HttpError, ValidationError } = await import('@/server/http/errors');
    const { ZodError } = await import('zod');
    const claims = { sub: 'user-1', email: 'staff@example.com', roles: ['admin'], officeIds: ['office-1'] };
    try {
      const params = routeCtx?.params ? await routeCtx.params : {};
      return await handler({ req, ctx: mockCtx, claims, params });
    } catch (e) {
      if (e instanceof ZodError) return fromHttpError(new ValidationError(e.flatten()));
      if (e instanceof HttpError) return fromHttpError(e);
      return Response.json({ error: { code: 'internal' } }, { status: 500 });
    }
  };
  return { withAuth, requireAuth: vi.fn() };
});

const deletePresetService = vi.fn();
const getPresetService = vi.fn();
const updatePresetService = vi.fn();
vi.mock('@/server/services/anonymizer-preset.service', () => ({
  deletePresetService: (...a: unknown[]) => deletePresetService(...a),
  getPresetService: (...a: unknown[]) => getPresetService(...a),
  updatePresetService: (...a: unknown[]) => updatePresetService(...a),
}));

const ID = 'preset-1';
const params = Promise.resolve({ id: ID });

async function callGet(): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/admin/anonymizer/presets/${ID}`), { params });
}
async function callPatch(body: unknown): Promise<Response> {
  const { PATCH } = await import('./route');
  const req = new NextRequest(`http://localhost/api/admin/anonymizer/presets/${ID}`, {
    method: 'PATCH', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return PATCH(req, { params });
}
async function callDelete(): Promise<Response> {
  const { DELETE } = await import('./route');
  return DELETE(new NextRequest(`http://localhost/api/admin/anonymizer/presets/${ID}`, { method: 'DELETE' }), { params });
}

describe('GET/PATCH/DELETE /api/admin/anonymizer/presets/[id]', () => {
  beforeEach(() => {
    deletePresetService.mockReset();
    getPresetService.mockReset();
    updatePresetService.mockReset();
  });

  it('GET returns the preset (200) scoped by id', async () => {
    getPresetService.mockResolvedValue({ id: ID });
    const res = await callGet();
    expect(res.status).toBe(200);
    expect(getPresetService).toHaveBeenCalledWith(mockCtx, ID);
  });

  it('GET maps a service NotFoundError to 404', async () => {
    const { NotFoundError } = await import('@/server/http/errors');
    getPresetService.mockRejectedValue(new NotFoundError('preset'));
    expect((await callGet()).status).toBe(404);
  });

  it('PATCH updates and returns 200 forwarding the raw body', async () => {
    updatePresetService.mockResolvedValue({ id: ID, name: 'New' });
    const res = await callPatch({ name: 'New' });
    expect(res.status).toBe(200);
    expect(updatePresetService).toHaveBeenCalledWith(mockCtx, ID, { name: 'New' });
  });

  it('DELETE returns the service result (200)', async () => {
    deletePresetService.mockResolvedValue({ ok: true });
    const res = await callDelete();
    expect(res.status).toBe(200);
    expect(deletePresetService).toHaveBeenCalledWith(mockCtx, ID);
  });
});
