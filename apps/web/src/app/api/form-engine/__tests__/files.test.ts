/**
 * Tests for POST /api/form-engine/files (MinIO upload) and GET/DELETE /files/[fileId].
 * Repositories and storage are mocked; only handler logic is tested.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

// ─── Module mocks ─────────────────────────────────────────────────────────────

vi.mock('@/server/http/with-auth', () => ({
  requireAuth: vi.fn(),
}));

vi.mock('@/server/auth/acl', () => ({
  enforce: vi.fn().mockResolvedValue(true),
}));

vi.mock('@/server/http/context', () => ({
  buildContext: vi.fn(() => ({
    requestId: 'test-id',
    ip: '127.0.0.1',
    prisma: {},
    redis: {},
    logger: { error: vi.fn(), info: vi.fn() },
  })),
  extractIp: vi.fn(() => '127.0.0.1'),
}));

vi.mock('@/server/auth/csrf', () => ({
  verifyCsrf: vi.fn(),
}));

vi.mock('@/server/storage', () => ({
  storage: {
    put: vi.fn().mockResolvedValue({ key: 'form-engine/uploads/test-key', etag: 'abc123' }),
    exists: vi.fn().mockResolvedValue(true),
    presign: vi.fn().mockResolvedValue('https://minio.example.com/presigned-url'),
    delete: vi.fn().mockResolvedValue(undefined),
  },
}));

import { requireAuth } from '@/server/http/with-auth';
import { storage } from '@/server/storage';

const mockClaims = {
  sub: 'user-123',
  email: 'author@example.com',
  roles: ['admin'],
  officeIds: ['office-1'],
  iat: Math.floor(Date.now() / 1000),
};

// ─── Tests — POST /files ──────────────────────────────────────────────────────

describe('POST /api/form-engine/files', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requireAuth).mockResolvedValue(mockClaims as never);
    vi.mocked(storage.put).mockResolvedValue({
      key: 'form-engine/uploads/uuid-test.pdf',
      etag: 'abc123',
    });
  });

  it('rejects non-multipart requests with 400', async () => {
    const { POST } = await import('../files/route');
    const req = new NextRequest('http://localhost/api/form-engine/files', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
  });

  it('rejects disallowed mime types', async () => {
    const { POST } = await import('../files/route');

    const formData = new FormData();
    const file = new File(['<html></html>'], 'evil.html', { type: 'text/html' });
    formData.append('file', file);

    const req = new NextRequest('http://localhost/api/form-engine/files', {
      method: 'POST',
      body: formData,
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
  });

  it('uploads a valid PDF and returns key+name+size', async () => {
    const { POST } = await import('../files/route');

    const pdfContent = Buffer.from('%PDF-1.4 test content');
    const formData = new FormData();
    const file = new File([pdfContent], 'form.pdf', { type: 'application/pdf' });
    formData.append('file', file);

    const req = new NextRequest('http://localhost/api/form-engine/files', {
      method: 'POST',
      body: formData,
    });
    const res = await POST(req);
    expect(res.status).toBe(201);

    const body = await res.json();
    expect(body).toHaveProperty('key');
    expect(body).toHaveProperty('name', 'form.pdf');
    expect(body).toHaveProperty('size');
    expect(storage.put).toHaveBeenCalledOnce();
  });
});

// ─── Tests — GET /files/[fileId] ──────────────────────────────────────────────

describe('GET /api/form-engine/files/[fileId]', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requireAuth).mockResolvedValue(mockClaims as never);
    vi.mocked(storage.exists).mockResolvedValue(true);
    vi.mocked(storage.presign).mockResolvedValue('https://minio.example.com/presigned-url');
  });

  it('returns 302 redirect to presigned URL for existing file', async () => {
    const { GET } = await import('../files/[fileId]/route');
    const req = new NextRequest('http://localhost/api/form-engine/files/form-engine%2Fuploads%2Fuuid-doc.pdf');
    const res = await GET(req, {
      params: Promise.resolve({ fileId: 'form-engine%2Fuploads%2Fuuid-doc.pdf' }),
    });
    expect(res.status).toBe(302);
    expect(storage.presign).toHaveBeenCalledOnce();
  });

  it('returns 404 for non-existent file', async () => {
    vi.mocked(storage.exists).mockResolvedValue(false);
    const { GET } = await import('../files/[fileId]/route');
    const req = new NextRequest('http://localhost/api/form-engine/files/missing-key');
    const res = await GET(req, {
      params: Promise.resolve({ fileId: 'missing-key' }),
    });
    expect(res.status).toBe(404);
  });
});

// ─── Tests — DELETE /files/[fileId] ───────────────────────────────────────────

describe('DELETE /api/form-engine/files/[fileId]', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requireAuth).mockResolvedValue(mockClaims as never);
    vi.mocked(storage.delete).mockResolvedValue(undefined);
  });

  it('deletes the file from MinIO and returns ok', async () => {
    const { DELETE } = await import('../files/[fileId]/route');
    const req = new NextRequest('http://localhost/api/form-engine/files/form-engine%2Fuploads%2Fuuid-doc.pdf', {
      method: 'DELETE',
    });
    const res = await DELETE(req, {
      params: Promise.resolve({ fileId: 'form-engine%2Fuploads%2Fuuid-doc.pdf' }),
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({ ok: true });
    expect(storage.delete).toHaveBeenCalledOnce();
  });
});
