/**
 * Tests for POST /api/reports/assets — report-designer image asset upload.
 *
 * Mocks:
 *  - @/server/http/context (buildContext, extractIp)
 *  - @/server/http/with-auth (withAuth + requireAuth passthrough)
 *  - @/server/auth/csrf (verifyCsrf)
 *  - @/server/storage (storage.put)
 *  - @/server/scan/magic-bytes (validateMagicBytes)
 *
 * Covers:
 *  1. 201 + { key } on a valid PNG upload.
 *  2. 400 when no file field is present.
 *  3. 400 for an unsupported MIME type.
 *  4. 400 when the file exceeds the size cap.
 *  5. 400 when magic-byte validation rejects a content-type spoof.
 *  6. 401 when unauthenticated.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

// ─── Mocks ────────────────────────────────────────────────────────────────────

const mockLogger = {
  info: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
  child: vi.fn().mockReturnThis(),
};

const mockCtx = {
  requestId: 'test-request-id',
  ip: '127.0.0.1',
  prisma: {},
  prismaReplica: null,
  redis: {},
  qc: {},
  logger: mockLogger,
  user: undefined as
    | { id: string; email: string; roles: string[]; officeIds: string[] }
    | undefined,
};

vi.mock('@/server/http/context', () => ({
  buildContext: vi.fn(() => mockCtx),
  extractIp: vi.fn(() => '127.0.0.1'),
}));

vi.mock('@/server/http/with-auth', () => {
  const requireAuth = vi.fn().mockResolvedValue({
    sub: 'user-1', email: 'test@example.com', roles: ['admin'], officeIds: ['office-1'],
  });
  const withAuth = (handler: any) => async (req: any, routeCtx?: any) => {
    const { fromHttpError } = await import('@/server/http/response');
    const { HttpError, ValidationError } = await import('@/server/http/errors');
    const { ZodError } = await import('zod');
    try {
      const claims = await requireAuth(req);
      const ctx = { ...mockCtx, user: { id: claims.sub, email: claims.email, roles: claims.roles, officeIds: claims.officeIds } };
      const params = routeCtx?.params ? await routeCtx.params : {};
      return await handler({ req, ctx, claims, params });
    } catch (e) {
      if (e instanceof ZodError) return fromHttpError(new ValidationError(e.flatten()));
      if (e instanceof HttpError) return fromHttpError(e);
      return Response.json({ error: { code: 'internal' } }, { status: 500 });
    }
  };
  return { requireAuth, withAuth };
});

vi.mock('@/server/auth/csrf', () => ({
  verifyCsrf: vi.fn(),
}));

const mockPut = vi.fn();
vi.mock('@/server/storage', () => ({
  storage: { put: (...args: unknown[]) => mockPut(...args) },
}));

const mockValidateMagicBytes = vi.fn();
vi.mock('@/server/scan/magic-bytes', () => ({
  validateMagicBytes: (...args: unknown[]) => mockValidateMagicBytes(...args),
}));

// ─── Import route AFTER mocks ─────────────────────────────────────────────────

import { POST } from './route';

// ─── Helpers ─────────────────────────────────────────────────────────────────

function makeUploadRequest(file?: File): NextRequest {
  const form = new FormData();
  if (file) form.set('file', file);
  return new NextRequest('http://localhost/api/reports/assets', {
    method: 'POST',
    body: form,
  });
}

function pngFile(bytes = [0x89, 0x50, 0x4e, 0x47], name = 'logo.png'): File {
  return new File([new Uint8Array(bytes)], name, { type: 'image/png' });
}

// ─── Tests ────────────────────────────────────────────────────────────────────

beforeEach(() => {
  vi.clearAllMocks();
  mockCtx.user = undefined;
  mockPut.mockResolvedValue({ key: 'reports/assets/k', etag: 'e' });
  mockValidateMagicBytes.mockResolvedValue({ ok: true, detectedMime: 'image/png' });
});

describe('POST /api/reports/assets', () => {
  it('returns 201 with a { key } under the reports/assets prefix', async () => {
    const res = await POST(makeUploadRequest(pngFile()), { params: Promise.resolve({}) });

    expect(res.status).toBe(201);
    const body = (await res.json()) as { key: string };
    expect(body.key).toMatch(/^reports\/assets\/.+-logo\.png$/);
    expect(mockPut).toHaveBeenCalledOnce();
  });

  it('returns 400 when no file field is present', async () => {
    const res = await POST(makeUploadRequest(), { params: Promise.resolve({}) });
    expect(res.status).toBe(400);
    expect(mockPut).not.toHaveBeenCalled();
  });

  it('returns 400 for an unsupported MIME type', async () => {
    const svg = new File(['<svg/>'], 'x.svg', { type: 'image/svg+xml' });
    const res = await POST(makeUploadRequest(svg), { params: Promise.resolve({}) });
    expect(res.status).toBe(400);
    expect(mockValidateMagicBytes).not.toHaveBeenCalled();
  });

  it('returns 400 when the file exceeds the size cap', async () => {
    const big = new File(
      [new Uint8Array(5 * 1024 * 1024 + 1)],
      'huge.png',
      { type: 'image/png' },
    );
    const res = await POST(makeUploadRequest(big), { params: Promise.resolve({}) });
    expect(res.status).toBe(400);
    expect(mockPut).not.toHaveBeenCalled();
  });

  it('returns 400 when magic-byte validation rejects the content', async () => {
    mockValidateMagicBytes.mockResolvedValue({ ok: false, reason: 'mime_mismatch' });
    const res = await POST(makeUploadRequest(pngFile()), { params: Promise.resolve({}) });
    expect(res.status).toBe(400);
    expect(mockPut).not.toHaveBeenCalled();
  });

  it('returns 401 when unauthenticated', async () => {
    const { requireAuth } = await import('@/server/http/with-auth');
    const { UnauthorizedError } = await import('@/server/http/errors');
    vi.mocked(requireAuth).mockRejectedValueOnce(new UnauthorizedError());

    const res = await POST(makeUploadRequest(pngFile()), { params: Promise.resolve({}) });
    expect(res.status).toBe(401);
  });
});
