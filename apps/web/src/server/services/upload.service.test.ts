// upload.service presign (UPL-005).
//
// Mocks the storage + multipart helpers (no live MinIO) and asserts the
// single-PUT vs multipart branch selection and the returned shape.

import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PresignRequest } from '@ga10/shared';
import { PRESIGN_CHUNK_SIZE } from '@ga10/shared';
import type { AccessClaims } from '@/server/auth/jwt';
import type { RequestContext } from '@/server/http/context';

vi.mock('@/server/storage/storage', () => ({
  storage: { presign: vi.fn(async () => 'https://minio.local/single-put-url') },
}));
vi.mock('@/server/storage/multipart', () => ({
  createMultipartUpload: vi.fn(async () => 'upload-id-xyz'),
  presignUploadPart: vi.fn(async () => 'https://minio.local/part-url?partNumber='),
}));

const ctx = {} as RequestContext;
const claims = { sub: 'u1', officeIds: ['o1'], roles: ['staff'] } as unknown as AccessClaims;

function req(overrides: Partial<PresignRequest> = {}): PresignRequest {
  return {
    entityType: 'library',
    entityId: 'lib-1',
    fileName: 'report final.pdf',
    fileMime: 'application/pdf',
    fileSize: 1024,
    ...overrides,
  };
}

afterEach(() => vi.clearAllMocks());

describe('presign', () => {
  it('returns a single PUT URL for a small file', async () => {
    const { presign } = await import('./upload.service');
    const res = await presign(ctx, claims, req({ fileSize: 1024 }));
    expect(res.multipart).toBe(false);
    expect(res.method).toBe('PUT');
    expect(res.url).toBe('https://minio.local/single-put-url');
    expect(res.headers['content-type']).toBe('application/pdf');
    expect(res.uploadId).toBeUndefined();
  });

  it('returns multipart=true, chunkSize=10MB, and an uploadId for a 100 MB file', async () => {
    const { presign } = await import('./upload.service');
    const res = await presign(ctx, claims, req({ fileSize: 100 * 1024 * 1024 }));
    expect(res.multipart).toBe(true);
    expect(res.chunkSize).toBe(PRESIGN_CHUNK_SIZE);
    expect(res.chunkSize).toBe(10 * 1024 * 1024);
    expect(res.uploadId).toBe('upload-id-xyz');
    expect(res.url).toContain('partNumber=');
  });

  it('sanitizes the filename in the storage key', async () => {
    const { presign } = await import('./upload.service');
    const res = await presign(ctx, claims, req({ fileName: '../../etc/passwd' }));
    // Path separators are stripped (no traversal); literal dots may remain but
    // are harmless without a slash. Key prefix is namespaced by entity.
    const fileSegment = res.key.split('/').at(-1) ?? '';
    expect(fileSegment).not.toContain('/');
    expect(fileSegment.endsWith('.._.._etc_passwd')).toBe(true);
    expect(res.key.startsWith('library/lib-1/')).toBe(true);
  });

  it('stamps an ISO expiry', async () => {
    const { presign } = await import('./upload.service');
    const res = await presign(ctx, claims, req());
    expect(() => new Date(res.expiresAt).toISOString()).not.toThrow();
    expect(new Date(res.expiresAt).getTime()).toBeGreaterThan(Date.now());
  });
});
