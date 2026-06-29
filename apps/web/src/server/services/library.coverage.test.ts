/**
 * Additional coverage for library.service.ts — targets exported functions NOT
 * exercised by library.service.test.ts (which covers list/get/quicklink-get/
 * createLink/initFileUpload/confirmFileUpload/getDownloadUrl/publish/archive/
 * delete/attachments).
 *
 * Here we cover the QuickLink flow, favorites, update/unpublish/unarchive,
 * progress, stats (popularity), AI metadata suggestion, the public download/
 * view gates, log-view, and the multipart session lifecycle — both success
 * and error/authorization paths.
 *
 * Mock strategy mirrors library.service.test.ts: enforce + repo + storage +
 * multipart + magic-bytes + scan queue mocked at the module boundary, plus the
 * AI client / embedding / rate-limit / link-metadata / embed-queue boundaries
 * the additional functions reach.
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
const mockComplete = vi.fn();
vi.mock('../ai/client', () => ({ llm: () => ({ complete: mockComplete }) }));
vi.mock('../auth/rate-limit', () => ({ checkAiUserRate: vi.fn().mockResolvedValue(undefined) }));
vi.mock('./link-metadata', () => ({ fetchLinkMetadata: vi.fn() }));

import { storage } from '../storage';
import {
  presignUploadPart,
  completeMultipartUpload as s3Complete,
  abortMultipartUpload as s3Abort,
  listParts,
} from '../storage/multipart';
import { checkAiUserRate } from '../auth/rate-limit';
import {
  enableQuickLink,
  disableQuickLink,
  getPublicDownloadUrl,
  getPublicViewPresignedUrl,
  toggleFavorite,
  updateItemService,
  unpublishItem,
  unarchiveItem,
  getStats,
  suggestMetadata,
  updateProgress,
  getProgressService,
  logViewService,
  presignPart,
  completeMultipartUpload,
  getMultipartStatus,
  abortMultipartUpload,
} from './library.service';
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from '../http/errors';

const ctx = {
  requestId: 'r1',
  ip: '127.0.0.1',
  prisma: { library: { update: vi.fn().mockResolvedValue(undefined) } } as never,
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

type UploadSession = NonNullable<Awaited<ReturnType<typeof repo.findUploadSession>>>;

function fakeSession(overrides: Partial<UploadSession> = {}): UploadSession {
  return {
    id: 'sess1',
    libraryId: 'lib1',
    uploadId: 's3-upload-1',
    fileKey: 'library/document/lib1/key',
    fileMime: 'application/pdf',
    fileSize: 1000,
    partSize: 5_242_880,
    totalParts: 2,
    status: 'active',
    kind: 'create',
    createdBy: 'u1',
    createdAt: new Date(),
    expiresAt: new Date(Date.now() + 86_400_000),
    ...overrides,
  } as unknown as UploadSession;
}

beforeEach(() => {
  vi.mocked(acl.enforce).mockReset().mockResolvedValue(true);
  for (const fn of Object.values(repo)) {
    if (typeof fn === 'function') vi.mocked(fn as ReturnType<typeof vi.fn>).mockReset();
  }
  vi.mocked(storage.presign).mockReset();
  vi.mocked(storage.delete).mockReset();
  vi.mocked(presignUploadPart).mockReset();
  vi.mocked(s3Complete).mockReset();
  vi.mocked(s3Abort).mockReset();
  vi.mocked(listParts).mockReset();
  vi.mocked(checkAiUserRate).mockReset().mockResolvedValue(undefined);
  mockComplete.mockReset();
  vi.mocked(repo.logAccess).mockResolvedValue(undefined);
  vi.mocked(repo.incrementView).mockResolvedValue(undefined);
  vi.mocked(repo.incrementDownload).mockResolvedValue(undefined);
});

// ── QuickLink ──────────────────────────────────────────────────────────────────

describe('enableQuickLink', () => {
  it('throws ForbiddenError when write denied', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(enableQuickLink(ctx, ROLES, 'lib1')).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('throws NotFoundError when item missing', async () => {
    vi.mocked(repo.findItemById).mockResolvedValue(null);
    await expect(enableQuickLink(ctx, ROLES, 'missing')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('throws ValidationError when item is not published', async () => {
    vi.mocked(repo.findItemById).mockResolvedValue({ ...fakeRow, status: 'draft' });
    await expect(enableQuickLink(ctx, ROLES, 'lib1')).rejects.toBeInstanceOf(ValidationError);
  });

  it('reuses an existing slug when present', async () => {
    vi.mocked(repo.findItemById).mockResolvedValue({ ...fakeRow, quickLink: 'existing-slug' });
    vi.mocked(repo.setQuickLink).mockResolvedValue(undefined);
    const result = await enableQuickLink(ctx, ROLES, 'lib1');
    expect(result.quickLink).toBe('existing-slug');
    expect(result.url).toContain('/library/ql/existing-slug');
    expect(repo.setQuickLink).toHaveBeenCalledWith(ctx.prisma, 'lib1', 'existing-slug');
  });

  it('generates a fresh slug when none set', async () => {
    vi.mocked(repo.findItemById).mockResolvedValue(fakeRow);
    vi.mocked(repo.setQuickLink).mockResolvedValue(undefined);
    const result = await enableQuickLink(ctx, ROLES, 'lib1');
    expect(result.quickLink).toMatch(/[0-9a-f-]{36}/);
  });
});

describe('disableQuickLink', () => {
  it('clears the slug when found', async () => {
    vi.mocked(repo.findItemById).mockResolvedValue(fakeRow);
    vi.mocked(repo.setQuickLink).mockResolvedValue(undefined);
    await disableQuickLink(ctx, ROLES, 'lib1');
    expect(repo.setQuickLink).toHaveBeenCalledWith(ctx.prisma, 'lib1', null);
  });

  it('throws NotFoundError when missing', async () => {
    vi.mocked(repo.findItemById).mockResolvedValue(null);
    await expect(disableQuickLink(ctx, ROLES, 'x')).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe('getPublicDownloadUrl — hardened gate', () => {
  it('throws NotFoundError when slug unknown', async () => {
    vi.mocked(repo.findItemByQuickLink).mockResolvedValue(null);
    await expect(getPublicDownloadUrl(ctx, 'bad')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('throws ConflictError when scan still pending', async () => {
    vi.mocked(repo.findItemByQuickLink).mockResolvedValue({ ...fakeRow, scanStatus: 'PENDING' });
    await expect(getPublicDownloadUrl(ctx, 's')).rejects.toBeInstanceOf(ConflictError);
  });

  it('throws ForbiddenError when infected', async () => {
    vi.mocked(repo.findItemByQuickLink).mockResolvedValue({ ...fakeRow, scanStatus: 'INFECTED' });
    await expect(getPublicDownloadUrl(ctx, 's')).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('returns a presigned URL and logs access when CLEAN', async () => {
    vi.mocked(repo.findItemByQuickLink).mockResolvedValue(fakeRow);
    vi.mocked(storage.presign).mockResolvedValue('https://minio.test/get');
    const result = await getPublicDownloadUrl(ctx, 's');
    expect(result.url).toContain('minio.test');
    expect(result.filename).toBe('doc.pdf');
    expect(repo.incrementDownload).toHaveBeenCalled();
  });
});

describe('getPublicViewPresignedUrl', () => {
  it('returns null when not CLEAN', async () => {
    vi.mocked(repo.findItemByQuickLink).mockResolvedValue({ ...fakeRow, scanStatus: 'PENDING' });
    expect(await getPublicViewPresignedUrl(ctx, 's')).toBeNull();
  });

  it('returns null when missing fileKey', async () => {
    vi.mocked(repo.findItemByQuickLink).mockResolvedValue({ ...fakeRow, fileKey: null });
    expect(await getPublicViewPresignedUrl(ctx, 's')).toBeNull();
  });

  it('returns a presigned URL for CLEAN file', async () => {
    vi.mocked(repo.findItemByQuickLink).mockResolvedValue(fakeRow);
    vi.mocked(storage.presign).mockResolvedValue('https://minio.test/view');
    expect(await getPublicViewPresignedUrl(ctx, 's')).toContain('minio.test');
  });
});

// ── Favorites ───────────────────────────────────────────────────────────────────

describe('toggleFavorite', () => {
  it('throws ForbiddenError when read denied', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(toggleFavorite(ctx, ROLES, 'lib1', true)).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('throws NotFoundError when item missing', async () => {
    vi.mocked(repo.findItemById).mockResolvedValue(null);
    await expect(toggleFavorite(ctx, ROLES, 'x', true)).rejects.toBeInstanceOf(NotFoundError);
  });

  it('adds a favorite when on=true', async () => {
    vi.mocked(repo.findItemById).mockResolvedValue(fakeRow);
    vi.mocked(repo.addFavorite).mockResolvedValue(undefined);
    const result = await toggleFavorite(ctx, ROLES, 'lib1', true);
    expect(result.favorited).toBe(true);
    expect(repo.addFavorite).toHaveBeenCalledWith(ctx.prisma, 'u1', 'lib1');
  });

  it('removes a favorite when on=false', async () => {
    vi.mocked(repo.findItemById).mockResolvedValue(fakeRow);
    vi.mocked(repo.removeFavorite).mockResolvedValue(undefined);
    const result = await toggleFavorite(ctx, ROLES, 'lib1', false);
    expect(result.favorited).toBe(false);
    expect(repo.removeFavorite).toHaveBeenCalledWith(ctx.prisma, 'u1', 'lib1');
  });
});

// ── Update / status transitions ─────────────────────────────────────────────────

describe('updateItemService', () => {
  it('throws NotFoundError when missing', async () => {
    vi.mocked(repo.findItemById).mockResolvedValue(null);
    await expect(updateItemService(ctx, ROLES, 'x', { name: 'New' } as never)).rejects.toBeInstanceOf(NotFoundError);
  });

  it('updates and returns the row', async () => {
    vi.mocked(repo.findItemById).mockResolvedValue(fakeRow);
    vi.mocked(repo.updateItem).mockResolvedValue({ ...fakeRow, name: 'New' });
    const result = await updateItemService(ctx, ROLES, 'lib1', { name: 'New' } as never);
    expect(result.name).toBe('New');
    expect(repo.updateItem).toHaveBeenCalledWith(ctx.prisma, 'lib1', expect.objectContaining({ name: 'New', updatedBy: 'u1' }));
  });
});

describe('unpublishItem / unarchiveItem', () => {
  it('unpublishItem sets status to draft', async () => {
    vi.mocked(repo.findItemById).mockResolvedValue(fakeRow);
    vi.mocked(repo.setStatus).mockResolvedValue(undefined);
    await unpublishItem(ctx, ROLES, 'lib1');
    expect(repo.setStatus).toHaveBeenCalledWith(ctx.prisma, 'lib1', 'draft', 'u1');
  });

  it('unarchiveItem requires admin and sets status to draft', async () => {
    vi.mocked(repo.findItemById).mockResolvedValue(fakeRow);
    vi.mocked(repo.setStatus).mockResolvedValue(undefined);
    await unarchiveItem(ctx, ROLES, 'lib1');
    expect(repo.setStatus).toHaveBeenCalledWith(ctx.prisma, 'lib1', 'draft', 'u1');
  });

  it('unarchiveItem throws ForbiddenError when admin denied', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(unarchiveItem(ctx, ROLES, 'lib1')).rejects.toBeInstanceOf(ForbiddenError);
  });
});

// ── Stats ───────────────────────────────────────────────────────────────────────

describe('getStats', () => {
  it('throws NotFoundError when missing', async () => {
    vi.mocked(repo.findItemById).mockResolvedValue(null);
    await expect(getStats(ctx, ROLES, 'x')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('pads a continuous day series and computes popularity', async () => {
    vi.mocked(repo.findItemById).mockResolvedValue({ ...fakeRow, viewCount: 10, downloadCount: 5 });
    vi.mocked(repo.dailyAccessCounts).mockResolvedValue([]);
    const result = await getStats(ctx, ROLES, 'lib1', 7);
    expect(result.daily).toHaveLength(7);
    expect(result.views).toBe(10);
    expect(result.downloads).toBe(5);
    // popularity is a normalized 0–100 score; with views+2*downloads=20 it is >0.
    expect(result.popularity).toBeGreaterThan(0);
    expect(result.popularity).toBeLessThanOrEqual(100);
  });

  it('returns 0 popularity when no activity', async () => {
    vi.mocked(repo.findItemById).mockResolvedValue({ ...fakeRow, viewCount: 0, downloadCount: 0 });
    vi.mocked(repo.dailyAccessCounts).mockResolvedValue([]);
    const result = await getStats(ctx, ROLES, 'lib1', 3);
    expect(result.popularity).toBe(0);
  });
});

// ── AI metadata suggestion ──────────────────────────────────────────────────────

describe('suggestMetadata', () => {
  it('throws ForbiddenError when write denied', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(suggestMetadata(ctx, ROLES, { filename: 'x.pdf' })).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('throws ValidationError when neither filename nor url given', async () => {
    await expect(suggestMetadata(ctx, ROLES, {})).rejects.toBeInstanceOf(ValidationError);
    expect(checkAiUserRate).toHaveBeenCalledWith('u1');
  });

  it('parses the LLM JSON for a file descriptor', async () => {
    mockComplete.mockResolvedValue({
      text: JSON.stringify({ name: 'Report', category: 'Finance', tags: ['Budget', 'Q1'], summary: 'A budget report.' }),
      model: 'test-model',
      usage: { inputTokens: 10, outputTokens: 5 },
    });
    const result = await suggestMetadata(ctx, ROLES, { filename: 'report.pdf', mime: 'application/pdf' });
    expect(result.name).toBe('Report');
    expect(result.category).toBe('Finance');
    expect(result.tags).toEqual(['budget', 'q1']); // lowercased
    expect(result.summary).toBe('A budget report.');
  });

  it('falls back to a filename-derived name on invalid JSON', async () => {
    mockComplete.mockResolvedValue({ text: 'not json', model: 'm' });
    const result = await suggestMetadata(ctx, ROLES, { filename: 'my_cool-file.pdf' });
    expect(result.name).toBe('my cool file');
    expect(result.tags).toEqual([]);
  });
});

// ── Progress ────────────────────────────────────────────────────────────────────

describe('progress', () => {
  it('updateProgress requires read and upserts', async () => {
    vi.mocked(repo.upsertProgress).mockResolvedValue(undefined);
    await updateProgress(ctx, ROLES, 'lib1', 'u1', 50, { page: 2 });
    expect(repo.upsertProgress).toHaveBeenCalledWith(ctx.prisma, 'lib1', 'u1', 50, { page: 2 });
  });

  it('updateProgress throws ForbiddenError when read denied', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(updateProgress(ctx, ROLES, 'lib1', 'u1', 50)).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('getProgressService returns the stored progress', async () => {
    vi.mocked(repo.findProgress).mockResolvedValue({ progressPct: 30, lastPosition: null });
    const result = await getProgressService(ctx, ROLES, 'lib1', 'u1');
    expect(result?.progressPct).toBe(30);
  });
});

// ── Log view ───────────────────────────────────────────────────────────────────

describe('logViewService', () => {
  it('increments view count only for view action', async () => {
    vi.mocked(repo.findItemById).mockResolvedValue(fakeRow);
    await logViewService(ctx, ROLES, 'lib1', 'view');
    expect(repo.incrementView).toHaveBeenCalledWith(ctx.prisma, 'lib1');
    expect(repo.logAccess).toHaveBeenCalled();
  });

  it('does not increment for non-view action', async () => {
    vi.mocked(repo.findItemById).mockResolvedValue(fakeRow);
    await logViewService(ctx, ROLES, 'lib1', 'open');
    expect(repo.incrementView).not.toHaveBeenCalled();
  });

  it('throws NotFoundError when item missing', async () => {
    vi.mocked(repo.findItemById).mockResolvedValue(null);
    await expect(logViewService(ctx, ROLES, 'x', 'view')).rejects.toBeInstanceOf(NotFoundError);
  });
});

// ── Multipart lifecycle ──────────────────────────────────────────────────────────

describe('presignPart', () => {
  it('throws NotFoundError when session missing', async () => {
    vi.mocked(repo.findUploadSession).mockResolvedValue(null);
    await expect(presignPart(ctx, ROLES, 'sess1', { partNumber: 1 } as never)).rejects.toBeInstanceOf(NotFoundError);
  });

  it('throws ValidationError when session not active', async () => {
    vi.mocked(repo.findUploadSession).mockResolvedValue(fakeSession({ status: 'completed' }));
    await expect(presignPart(ctx, ROLES, 'sess1', { partNumber: 1 } as never)).rejects.toBeInstanceOf(ValidationError);
  });

  it('throws ForbiddenError when session belongs to another user', async () => {
    vi.mocked(repo.findUploadSession).mockResolvedValue(fakeSession({ createdBy: 'other' }));
    await expect(presignPart(ctx, ROLES, 'sess1', { partNumber: 1 } as never)).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('throws ValidationError when part number exceeds total', async () => {
    vi.mocked(repo.findUploadSession).mockResolvedValue(fakeSession());
    await expect(presignPart(ctx, ROLES, 'sess1', { partNumber: 99 } as never)).rejects.toBeInstanceOf(ValidationError);
  });

  it('returns a presigned part URL on success', async () => {
    vi.mocked(repo.findUploadSession).mockResolvedValue(fakeSession());
    vi.mocked(presignUploadPart).mockResolvedValue('https://minio.test/part-1');
    const result = await presignPart(ctx, ROLES, 'sess1', { partNumber: 1 } as never);
    expect(result).toEqual({ partNumber: 1, uploadUrl: 'https://minio.test/part-1' });
  });
});

describe('getMultipartStatus', () => {
  it('returns the listed uploaded parts for an active session', async () => {
    vi.mocked(repo.findUploadSession).mockResolvedValue(fakeSession());
    vi.mocked(listParts).mockResolvedValue([{ PartNumber: 1 }, { PartNumber: 2 }] as never);
    const result = await getMultipartStatus(ctx, ROLES, 'sess1');
    expect(result.status).toBe('active');
    expect(result.uploadedParts).toEqual([1, 2]);
    expect(result.totalParts).toBe(2);
  });

  it('returns empty parts for a non-active session without hitting S3', async () => {
    vi.mocked(repo.findUploadSession).mockResolvedValue(fakeSession({ status: 'completed' }));
    const result = await getMultipartStatus(ctx, ROLES, 'sess1');
    expect(result.status).toBe('completed');
    expect(result.uploadedParts).toEqual([]);
    expect(listParts).not.toHaveBeenCalled();
  });
});

describe('completeMultipartUpload', () => {
  it('throws NotFoundError when the library row is gone', async () => {
    vi.mocked(repo.findUploadSession).mockResolvedValue(fakeSession());
    vi.mocked(repo.findItemById).mockResolvedValue(null);
    await expect(
      completeMultipartUpload(ctx, ROLES, 'sess1', { parts: [] } as never),
    ).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe('abortMultipartUpload', () => {
  it('aborts the S3 upload and marks the session aborted', async () => {
    vi.mocked(repo.findUploadSession).mockResolvedValue(fakeSession());
    vi.mocked(s3Abort).mockResolvedValue(undefined);
    vi.mocked(repo.setUploadSessionStatus).mockResolvedValue(undefined);
    await abortMultipartUpload(ctx, ROLES, 'sess1');
    expect(s3Abort).toHaveBeenCalledWith('library/document/lib1/key', 's3-upload-1');
    expect(repo.setUploadSessionStatus).toHaveBeenCalledWith(ctx.prisma, 'sess1', 'aborted');
  });

  it('throws ValidationError when session not active', async () => {
    vi.mocked(repo.findUploadSession).mockResolvedValue(fakeSession({ status: 'aborted' }));
    await expect(abortMultipartUpload(ctx, ROLES, 'sess1')).rejects.toBeInstanceOf(ValidationError);
  });
});
