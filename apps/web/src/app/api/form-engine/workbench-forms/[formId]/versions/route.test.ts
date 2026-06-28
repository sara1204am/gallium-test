import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const mockCtx = { requestId: 'r', ip: '127.0.0.1', prisma: {}, redis: {}, user: { id: 'user-1' }, logger: mockLogger };

vi.mock('@/server/http/context', () => ({ buildContext: vi.fn(() => mockCtx), extractIp: vi.fn(() => '127.0.0.1') }));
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

const enforce = vi.fn();
vi.mock('@/server/auth/acl', () => ({ enforce: (...a: unknown[]) => enforce(...a) }));

const listFormVersions = vi.fn();
const snapshotFormService = vi.fn();
vi.mock('@/server/services/form-engine/authoring.service', () => ({
  listFormVersions: (...a: unknown[]) => listFormVersions(...a),
  snapshotFormService: (...a: unknown[]) => snapshotFormService(...a),
}));

const ID = 'form-1';
const params = Promise.resolve({ formId: ID });
async function callGet(): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/form-engine/workbench-forms/${ID}/versions`), { params });
}
async function callPost(body?: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest(`http://localhost/api/form-engine/workbench-forms/${ID}/versions`, {
    method: 'POST',
    body: body === undefined ? undefined : JSON.stringify(body),
    headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params });
}

describe('GET/POST /api/form-engine/workbench-forms/[formId]/versions', () => {
  beforeEach(() => {
    enforce.mockReset().mockResolvedValue(true);
    listFormVersions.mockReset();
    snapshotFormService.mockReset();
  });

  it('GET lists versions (200)', async () => {
    listFormVersions.mockResolvedValue([{ version: 2 }, { version: 1 }]);
    const res = await callGet();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual([{ version: 2 }, { version: 1 }]);
  });

  it('POST snapshots (201) and echoes the formId', async () => {
    snapshotFormService.mockResolvedValue({ version: 3 });
    const res = await callPost({ notes: 'checkpoint' });
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ version: 3, formId: ID });
  });

  it('POST tolerates a missing body (defaults to {})', async () => {
    snapshotFormService.mockResolvedValue({ version: 4 });
    const res = await callPost();
    expect(res.status).toBe(201);
  });

  it('POST returns 403 when Casbin denies author', async () => {
    enforce.mockResolvedValue(false);
    expect((await callPost({})).status).toBe(403);
    expect(snapshotFormService).not.toHaveBeenCalled();
  });
});
