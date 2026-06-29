/**
 * Coverage for the exported library.service functions NOT exercised by
 * library.service.test.ts or library.coverage.test.ts:
 *   - initMultipartUpload
 *   - replaceFileInit (single-PUT + multipart branches)
 *   - restoreVersion
 *
 * Mock strategy mirrors library.coverage.test.ts.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as acl from '../auth/acl';
import * as repo from '../repositories/library.repository';

vi.mock('../auth/acl', () => ({ enforce: vi.fn() }));

vi.mock('../repositories/library.repository', () => ({
  findAllItems: vi.fn(),
  findItemsByEmbedding: vi.fn(),
  findItemById: vi.fn(),
  findItemByQuickLink: vi.fn(),
  createItem: vi.fn(),
  updateItem: vi.fn(),
  setStatus: vi.fn(),
  setQuickLink: vi.fn(),
  softDeleteItem: vi.fn(),
  incrementView: vi.fn(),
  incrementDownload: vi.fn(),
  logAccess: vi.fn(),
  findAttachmentsByEntity: vi.fn(),
  attachItem: vi.fn(),
  detachItem: vi.fn(),
  upsertProgress: vi.fn(),
  findProgress: vi.fn(),
  createUploadSession: vi.fn(),
  findUploadSession: vi.fn(),
  setUploadSessionStatus: vi.fn(),
  createFileVersion: vi.fn(),
  swapLibraryFile: vi.fn(),
  addFavorite: vi.fn(),
  removeFavorite: vi.fn(),
  isFavorited: vi.fn(),
  lastAccessedAt: vi.fn(),
  dailyAccessCounts: vi.fn(),
}));

vi.mock('../storage', () => ({
  storage: { presign: vi.fn(), exists: vi.fn(), delete: vi.fn() },
}));

vi.mock('../storage/multipart', () => ({
  createMultipartUpload: vi.fn(),
  presignUploadPart: vi.fn(),
  completeMultipartUpload: vi.fn(),
  abortMultipartUpload: vi.fn(),
  listParts: vi.fn(),
  getObjectRange: vi.fn(),
  headObject: vi.fn(),
}));

vi.mock('../scan/magic-bytes', () => ({ validateMagicBytes: vi.fn() }));
vi.mock('../queues/library-scan.queue', () => ({
  libraryScanQueue: { add: vi.fn().mockResolvedValue(undefined) },
}));
vi.mock('../queues/embed-library.queue', () => ({
  embedLibraryQueue: { add: vi.fn().mockResolvedValue(undefined) },
}));
vi.mock('../ai/embedding', () => ({ embed: vi.fn(), fmtVector: vi.fn(() => '[0,0]') }));
vi.mock('../ai/client', () => ({ llm: () => ({ complete: vi.fn() }) }));
vi.mock('../auth/rate-limit', () => ({ checkAiUserRate: vi.fn().mockResolvedValue(undefined) }));
vi.mock('./link-metadata', () => ({ fetchLinkMetadata: vi.fn() }));

import { storage } from '../storage';
import { createMultipartUpload } from '../storage/multipart';
import {
  initMultipartUpload,
  replaceFileInit,
  restoreVersion,
} from './library.service';
import { ForbiddenError, NotFoundError, ValidationError } from '../http/errors';

// A prisma stub whose $transaction runs the callback against a tx that exposes
// the same library_file_version finder used by restoreVersion.
const versionFindUnique = vi.fn();
const ctx = {
  requestId: 'r1',
  ip: '127.0.0.1',
  prisma: {
    // biome-ignore lint/suspicious/noExplicitAny: tx callback passthrough.
    $transaction: vi.fn(async (cb: any) => cb(ctx.prisma)),
    library: { update: vi.fn().mockResolvedValue(undefined) },
    library_file_version: { findUnique: (...a: unknown[]) => versionFindUnique(...a) },
  } as never,
  prismaReplica: null,
  redis: {} as never,
  qc: {} as never,
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: () => ({ info: vi.fn() }) } as never,
  user: { id: 'u1', email: 'a@b.com', roles: ['admin'], officeIds: ['o1'] },
};

const ROLES = ['admin'];

const fakeRow = {
  id: 'lib1',
  name: 'Doc',
  description: null,
  type: 'document',
  fileName: 'doc.pdf',
  fileSize: 1000,
  fileMime: 'application/pdf',
  fileKey: 'library/document/lib1/uuid-doc.pdf',
  url: null,
  embedCode: null,
  updatedBy: null,
  categoryCt: null,
  tags: [],
  quickLink: null,
  status: 'published',
  sortOrder: 0,
  viewCount: 0,
  downloadCount: 0,
  officeId: null,
  createdAt: new Date(),
  updatedAt: 0,
  expiresAt: null,
  scanStatus: 'CLEAN',
  createdBy: 'u1',
} as unknown as import('../repositories/library.repository').LibraryFullRow;

const initInput = {
  name: 'Big',
  type: 'video' as const,
  fileName: 'big.mp4',
  fileMime: 'video/mp4',
  fileSize: 50_000_000,
  sortOrder: 0,
};

beforeEach(() => {
  vi.mocked(acl.enforce).mockReset().mockResolvedValue(true);
  for (const fn of Object.values(repo)) {
    if (typeof fn === 'function') vi.mocked(fn as ReturnType<typeof vi.fn>).mockReset();
  }
  vi.mocked(storage.presign).mockReset();
  vi.mocked(createMultipartUpload).mockReset();
  versionFindUnique.mockReset();
  vi.mocked(repo.logAccess).mockResolvedValue(undefined);
  vi.mocked(repo.createFileVersion).mockResolvedValue({ version: 3 } as never);
  vi.mocked(repo.swapLibraryFile).mockResolvedValue(undefined as never);
});

// ── initMultipartUpload ──────────────────────────────────────────────────────

describe('initMultipartUpload', () => {
  it('throws ForbiddenError when write denied', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(initMultipartUpload(ctx, ROLES, 'u1', initInput)).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('throws ValidationError for unsupported MIME', async () => {
    await expect(
      initMultipartUpload(ctx, ROLES, 'u1', { ...initInput, fileMime: 'application/x-msdownload' }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it('creates the draft row + S3 multipart session', async () => {
    vi.mocked(repo.createItem).mockResolvedValue(fakeRow);
    vi.mocked(createMultipartUpload).mockResolvedValue('s3-upload-1');
    vi.mocked(repo.createUploadSession).mockResolvedValue({ id: 'sess1' } as never);
    const result = await initMultipartUpload(ctx, ROLES, 'u1', initInput);
    expect(result.sessionId).toBe('sess1');
    expect(result.libraryId).toBe('lib1');
    expect(result.totalParts).toBeGreaterThan(0);
    expect(result.item.id).toBe('lib1');
    expect(createMultipartUpload).toHaveBeenCalled();
  });
});

// ── replaceFileInit ──────────────────────────────────────────────────────────

const replaceInput = { fileName: 'new.pdf', fileMime: 'application/pdf', fileSize: 2000 };

describe('replaceFileInit', () => {
  it('throws NotFoundError when item missing', async () => {
    vi.mocked(repo.findItemById).mockResolvedValue(null);
    await expect(replaceFileInit(ctx, ROLES, 'u1', 'x', replaceInput)).rejects.toBeInstanceOf(NotFoundError);
  });

  it('throws ValidationError when item is not a file item', async () => {
    vi.mocked(repo.findItemById).mockResolvedValue({ ...fakeRow, fileKey: null });
    await expect(replaceFileInit(ctx, ROLES, 'u1', 'lib1', replaceInput)).rejects.toBeInstanceOf(ValidationError);
  });

  it('throws ValidationError for unsupported MIME', async () => {
    vi.mocked(repo.findItemById).mockResolvedValue(fakeRow);
    await expect(
      replaceFileInit(ctx, ROLES, 'u1', 'lib1', { ...replaceInput, fileMime: 'application/x-msdownload' }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it('returns a single-PUT result for small files', async () => {
    vi.mocked(repo.findItemById).mockResolvedValue(fakeRow);
    vi.mocked(storage.presign).mockResolvedValue('https://minio/put');
    const result = await replaceFileInit(ctx, ROLES, 'u1', 'lib1', replaceInput);
    expect(result.mode).toBe('single');
    if (result.mode === 'single') {
      expect(result.uploadUrl).toContain('minio');
      expect(result.libraryId).toBe('lib1');
    }
    expect(result.snapshotVersion).toBe(3);
    expect(repo.createFileVersion).toHaveBeenCalled();
    expect(repo.swapLibraryFile).toHaveBeenCalled();
  });

  it('returns a multipart session for large files', async () => {
    vi.mocked(repo.findItemById).mockResolvedValue(fakeRow);
    vi.mocked(createMultipartUpload).mockResolvedValue('s3-upload-2');
    vi.mocked(repo.createUploadSession).mockResolvedValue({ id: 'sess2' } as never);
    const result = await replaceFileInit(ctx, ROLES, 'u1', 'lib1', {
      ...replaceInput,
      fileSize: 50_000_000,
    });
    expect(result.mode).toBe('multipart');
    if (result.mode === 'multipart') {
      expect(result.session.sessionId).toBe('sess2');
      expect(result.session.libraryId).toBe('lib1');
    }
  });
});

// ── restoreVersion ───────────────────────────────────────────────────────────

describe('restoreVersion', () => {
  it('throws NotFoundError when item missing', async () => {
    vi.mocked(repo.findItemById).mockResolvedValue(null);
    await expect(restoreVersion(ctx, ROLES, 'u1', 'x', 'v1')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('throws ValidationError when item is not a file item', async () => {
    vi.mocked(repo.findItemById).mockResolvedValue({ ...fakeRow, fileKey: null });
    await expect(restoreVersion(ctx, ROLES, 'u1', 'lib1', 'v1')).rejects.toBeInstanceOf(ValidationError);
  });

  it('throws NotFoundError when the version belongs to another item', async () => {
    vi.mocked(repo.findItemById).mockResolvedValue(fakeRow);
    versionFindUnique.mockResolvedValue({ id: 'v1', libraryId: 'OTHER', fileKey: 'k', fileName: 'old.pdf', fileSize: 5, fileMime: 'application/pdf' });
    await expect(restoreVersion(ctx, ROLES, 'u1', 'lib1', 'v1')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('snapshots + swaps to the old version and returns the updated item', async () => {
    vi.mocked(repo.findItemById)
      .mockResolvedValueOnce(fakeRow) // existing lookup
      .mockResolvedValueOnce({ ...fakeRow, fileName: 'old.pdf' }); // post-swap lookup
    versionFindUnique.mockResolvedValue({
      id: 'v1', libraryId: 'lib1', fileKey: 'library/document/lib1/old', fileName: 'old.pdf', fileSize: 5, fileMime: 'application/pdf', scanStatus: 'CLEAN',
    });
    const result = await restoreVersion(ctx, ROLES, 'u1', 'lib1', 'v1');
    expect(result.fileName).toBe('old.pdf');
    expect(repo.swapLibraryFile).toHaveBeenCalledWith(ctx.prisma, 'lib1', expect.objectContaining({ fileName: 'old.pdf' }));
    expect(repo.logAccess).toHaveBeenCalled();
  });
});
