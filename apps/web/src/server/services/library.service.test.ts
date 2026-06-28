import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as acl from '../auth/acl';
import * as repo from '../repositories/library.repository';

vi.mock('../auth/acl', () => ({ enforce: vi.fn() }));

// office-scope's descendant expansion — passthrough (no descendants in fixtures).
vi.mock('../repositories/office.repository', () => ({
  getOfficeIdsWithDescendants: vi.fn((_p: unknown, ids: string[]) => Promise.resolve(ids)),
}));

vi.mock('../repositories/library.repository', () => ({
  findAllItems: vi.fn(),
  findItemById: vi.fn(),
  findItemByQuickLink: vi.fn(),
  createItem: vi.fn(),
  updateItem: vi.fn(),
  setStatus: vi.fn(),
  softDeleteItem: vi.fn(),
  incrementView: vi.fn(),
  incrementDownload: vi.fn(),
  logAccess: vi.fn(),
  confirmUploadFile: vi.fn(),
  findAttachmentsByEntity: vi.fn(),
  attachItem: vi.fn(),
  detachItem: vi.fn(),
  upsertProgress: vi.fn(),
  findProgress: vi.fn(),
  lastAccessedAt: vi.fn(),
  isFavorited: vi.fn(),
  addFavorite: vi.fn(),
  removeFavorite: vi.fn(),
  listFavoriteIds: vi.fn(),
  dailyAccessCounts: vi.fn(),
}));

vi.mock('../storage', () => ({
  storage: {
    presign: vi.fn(),
    exists: vi.fn(),
    delete: vi.fn(),
  },
}));

vi.mock('../storage/multipart', () => ({
  headObject: vi.fn(),
  getObjectRange: vi.fn(),
}));

vi.mock('../scan/magic-bytes', () => ({
  validateMagicBytes: vi.fn(),
}));

vi.mock('../queues/library-scan.queue', () => ({
  libraryScanQueue: { add: vi.fn().mockResolvedValue(undefined) },
}));

import { storage } from '../storage';
import { headObject, getObjectRange } from '../storage/multipart';
import { validateMagicBytes } from '../scan/magic-bytes';
import {
  listItems,
  getItem,
  getByQuickLink,
  createLinkItem,
  initFileUpload,
  confirmFileUpload,
  publishItem,
  archiveItem,
  updateItemService,
  deleteItemService,
  getDownloadUrl,
  listAttachments,
  attachLibraryItem,
  detachLibraryItem,
} from './library.service';
import { ForbiddenError, NotFoundError, ValidationError } from '../http/errors';

const ctx = {
  requestId: 'r1',
  ip: '127.0.0.1',
  prisma: { library: { update: vi.fn().mockResolvedValue(undefined) } } as never,
  prismaReplica: null,
  redis: {} as never,
  qc: {} as never,
  logger: { info: vi.fn(), error: vi.fn(), child: () => ({ info: vi.fn() }) } as never,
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

beforeEach(() => {
  vi.mocked(acl.enforce).mockReset();
  for (const fn of Object.values(repo)) {
    if (typeof fn === 'function') vi.mocked(fn as ReturnType<typeof vi.fn>).mockReset();
  }
  vi.mocked(storage.presign).mockReset();
  vi.mocked(storage.exists).mockReset();
  vi.mocked(storage.delete).mockReset();
  vi.mocked(headObject).mockReset();
  vi.mocked(getObjectRange).mockReset();
  vi.mocked(validateMagicBytes).mockReset();
  vi.mocked(repo.incrementView).mockResolvedValue(undefined);
  vi.mocked(repo.incrementDownload).mockResolvedValue(undefined);
  vi.mocked(repo.logAccess).mockResolvedValue(undefined);
});

describe('library.service — listItems', () => {
  it('throws ForbiddenError when read denied', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(listItems(ctx, ROLES, { limit: 20 } as never)).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('returns items when permitted', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findAllItems).mockResolvedValue({ items: [fakeRow], nextCursor: null, total: 1 });
    const result = await listItems(ctx, ROLES, { limit: 20 } as never);
    expect(result.items).toHaveLength(1);
    expect(result.items[0]?.id).toBe('lib1');
  });
});

describe('library.service — getItem', () => {
  it('throws ForbiddenError when read denied', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(getItem(ctx, ROLES, 'lib1')).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('throws NotFoundError when item not found', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findItemById).mockResolvedValue(null);
    await expect(getItem(ctx, ROLES, 'missing')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('returns item when found and permitted', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findItemById).mockResolvedValue(fakeRow);
    const result = await getItem(ctx, ROLES, 'lib1');
    expect(result.id).toBe('lib1');
  });
});

describe('library.service — getByQuickLink', () => {
  it('throws NotFoundError when slug not found', async () => {
    vi.mocked(repo.findItemByQuickLink).mockResolvedValue(null);
    await expect(getByQuickLink(ctx, 'bad-slug')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('returns item and logs view on success', async () => {
    vi.mocked(repo.findItemByQuickLink).mockResolvedValue(fakeRow);
    const result = await getByQuickLink(ctx, 'my-link');
    expect(result.id).toBe('lib1');
    expect(repo.incrementView).toHaveBeenCalled();
    expect(repo.logAccess).toHaveBeenCalled();
  });
});

describe('library.service — createLinkItem', () => {
  it('throws ForbiddenError when write denied', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(
      createLinkItem(ctx, ROLES, 'u1', { name: 'Link', type: 'link', url: 'https://ex.com', sortOrder: 0 }),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('creates item when permitted', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.createItem).mockResolvedValue(fakeRow);
    const result = await createLinkItem(ctx, ROLES, 'u1', { name: 'Link', type: 'link', url: 'https://ex.com', sortOrder: 0 });
    expect(result.id).toBe('lib1');
  });
});

describe('library.service — initFileUpload', () => {
  it('throws ForbiddenError when write denied', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(
      initFileUpload(ctx, ROLES, 'u1', { name: 'f', type: 'document', fileName: 'f.pdf', fileSize: 10, fileMime: 'application/pdf', sortOrder: 0 }),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('throws ValidationError for unsupported MIME type', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    await expect(
      initFileUpload(ctx, ROLES, 'u1', { name: 'f', type: 'document', fileName: 'f.exe', fileSize: 10, fileMime: 'application/x-executable', sortOrder: 0 }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it('returns upload init result for valid PDF', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.createItem).mockResolvedValue(fakeRow);
    vi.mocked(storage.presign).mockResolvedValue('https://minio.test/put-url');
    const result = await initFileUpload(ctx, ROLES, 'u1', {
      name: 'Doc',
      type: 'document',
      fileName: 'doc.pdf',
      fileSize: 1000,
      fileMime: 'application/pdf',
      sortOrder: 0,
    });
    expect(result.uploadUrl).toContain('minio.test');
    expect(result.item.id).toBe('lib1');
  });
});

describe('library.service — confirmFileUpload', () => {
  it('throws ForbiddenError when write denied', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(confirmFileUpload(ctx, ROLES, 'lib1')).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('throws NotFoundError when item not found', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findItemById).mockResolvedValue(null);
    await expect(confirmFileUpload(ctx, ROLES, 'missing')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('throws ValidationError when file not uploaded yet', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findItemById).mockResolvedValue(fakeRow);
    // HeadObject rejects with a NotFound when the presigned PUT never landed.
    vi.mocked(headObject).mockRejectedValue(
      Object.assign(new Error('Not Found'), { name: 'NotFound' }),
    );
    await expect(confirmFileUpload(ctx, ROLES, 'lib1')).rejects.toBeInstanceOf(ValidationError);
  });

  it('confirms upload when file present', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findItemById)
      .mockResolvedValueOnce(fakeRow)
      .mockResolvedValueOnce({ ...fakeRow, scanStatus: 'PENDING' });
    vi.mocked(headObject).mockResolvedValue({ contentLength: 1000, contentType: 'application/pdf' });
    vi.mocked(getObjectRange).mockResolvedValue(Buffer.from('%PDF-1.4'));
    vi.mocked(validateMagicBytes).mockResolvedValue({ ok: true, detectedMime: 'application/pdf' });
    const result = await confirmFileUpload(ctx, ROLES, 'lib1');
    expect(result.id).toBe('lib1');
    // The hardened pipeline sets scanStatus to PENDING and enqueues the scan job.
    expect(result.scanStatus).toBe('PENDING');
  });
});

describe('library.service — getDownloadUrl', () => {
  it('throws ForbiddenError when read denied', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(getDownloadUrl(ctx, ROLES, 'lib1')).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('throws ForbiddenError when file is infected', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findItemById).mockResolvedValue({ ...fakeRow, scanStatus: 'INFECTED' });
    await expect(getDownloadUrl(ctx, ROLES, 'lib1')).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('throws ForbiddenError when item not published', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findItemById).mockResolvedValue({ ...fakeRow, status: 'draft' });
    await expect(getDownloadUrl(ctx, ROLES, 'lib1')).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('returns download URL when clean and published', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findItemById).mockResolvedValue(fakeRow);
    vi.mocked(storage.presign).mockResolvedValue('https://minio.test/get-url');
    const result = await getDownloadUrl(ctx, ROLES, 'lib1');
    expect(result.url).toContain('minio.test');
    expect(result.filename).toBe('doc.pdf');
  });
});

describe('library.service — publishItem / archiveItem / deleteItemService', () => {
  it('publishItem throws ForbiddenError when write denied', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(publishItem(ctx, ROLES, 'lib1')).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('publishItem throws NotFoundError when item not found', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findItemById).mockResolvedValue(null);
    await expect(publishItem(ctx, ROLES, 'missing')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('archiveItem throws ForbiddenError when admin denied', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(archiveItem(ctx, ROLES, 'lib1')).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('deleteItemService throws NotFoundError when not found', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findItemById).mockResolvedValue(null);
    await expect(deleteItemService(ctx, ROLES, 'missing')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('deleteItemService soft-deletes when found', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findItemById).mockResolvedValue(fakeRow);
    vi.mocked(repo.softDeleteItem).mockResolvedValue(undefined);
    await expect(deleteItemService(ctx, ROLES, 'lib1')).resolves.toBeUndefined();
    expect(repo.softDeleteItem).toHaveBeenCalledWith(ctx.prisma, 'lib1');
  });
});

describe('library.service — attachments', () => {
  it('listAttachments throws ForbiddenError when read denied', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(listAttachments(ctx, ROLES, 'beneficiary', 'b1')).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('attachLibraryItem throws ForbiddenError when write denied', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(
      attachLibraryItem(ctx, ROLES, 'u1', { libraryId: 'lib1', entityType: 'beneficiary', entityId: 'b1' }),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('detachLibraryItem throws ForbiddenError when write denied', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(detachLibraryItem(ctx, ROLES, 'att1')).rejects.toBeInstanceOf(ForbiddenError);
  });
});

// SEC-01 — IDOR: by-id access must be office-scoped. A user scoped to office A
// must not be able to read/mutate an item that belongs to office B. The repo's
// `findItemById` enforces `officeId IN (officeIds)`; here we mock it to return
// null for the out-of-scope lookup (mirroring the DB filter) and assert the
// service surfaces a 404 and passes the resolved scope to the repo.
describe('library.service — office-scope (SEC-01 IDOR)', () => {
  // A scoped (non-admin) user: holds read+write but NOT the `library:*` admin
  // action, so `resolveOfficeScope` resolves to their office allowlist.
  const scopedCtx = {
    ...ctx,
    user: { id: 'u2', email: 's@b.com', roles: ['editor'], officeIds: ['officeA'] },
  };
  const scopedRoles = ['editor'];

  // enforce(roles, 'library:*', 'admin') → false (scoped); everything else true.
  function scopedEnforce(): void {
    vi.mocked(acl.enforce).mockImplementation(
      (_roles: string[], _resource: string, action: string) => Promise.resolve(action !== 'admin'),
    );
  }

  it('getItem returns NotFound for an item belonging to another office', async () => {
    scopedEnforce();
    // Repo filters by officeId IN (officeA); a B-owned item is invisible → null.
    vi.mocked(repo.findItemById).mockResolvedValue(null);
    await expect(getItem(scopedCtx, scopedRoles, 'libB')).rejects.toBeInstanceOf(NotFoundError);
    expect(repo.findItemById).toHaveBeenCalledWith(scopedCtx.prisma, 'libB', { officeIds: ['officeA'] });
  });

  it('updateItemService returns NotFound for an item belonging to another office', async () => {
    scopedEnforce();
    vi.mocked(repo.findItemById).mockResolvedValue(null);
    await expect(
      updateItemService(scopedCtx, scopedRoles, 'libB', { name: 'x' } as never),
    ).rejects.toBeInstanceOf(NotFoundError);
    expect(repo.findItemById).toHaveBeenCalledWith(scopedCtx.prisma, 'libB', { officeIds: ['officeA'] });
    expect(repo.updateItem).not.toHaveBeenCalled();
  });

  it('getItem succeeds for an in-scope item (scope passed to repo)', async () => {
    scopedEnforce();
    vi.mocked(repo.findItemById).mockResolvedValue({ ...fakeRow, officeId: 'officeA' });
    vi.mocked(repo.lastAccessedAt).mockResolvedValue(null);
    vi.mocked(repo.isFavorited).mockResolvedValue(false);
    const result = await getItem(scopedCtx, scopedRoles, 'lib1');
    expect(result.id).toBe('lib1');
    expect(repo.findItemById).toHaveBeenCalledWith(scopedCtx.prisma, 'lib1', { officeIds: ['officeA'] });
  });

  it('admin resolves to undefined scope and can access any item', async () => {
    // admin holds the `library:*` admin action → resolveOfficeScope === undefined.
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findItemById).mockResolvedValue({ ...fakeRow, officeId: 'officeB' });
    vi.mocked(repo.lastAccessedAt).mockResolvedValue(null);
    vi.mocked(repo.isFavorited).mockResolvedValue(false);
    const result = await getItem(ctx, ROLES, 'libB');
    expect(result.id).toBe('lib1');
    // undefined scope = no office filter; admin sees cross-office.
    expect(repo.findItemById).toHaveBeenCalledWith(ctx.prisma, 'libB', { officeIds: undefined });
  });

  it('listItems narrows a client officeId outside scope to the caller scope', async () => {
    scopedEnforce();
    vi.mocked(repo.findAllItems).mockResolvedValue({ items: [], nextCursor: null, total: 0 });
    // Client asks for officeB (not in scope) → narrowed back to the full scope [officeA].
    await listItems(scopedCtx, scopedRoles, { limit: 20, officeId: 'officeB' } as never);
    expect(repo.findAllItems).toHaveBeenCalledWith(
      scopedCtx.prisma,
      expect.objectContaining({ officeIds: ['officeA'] }),
    );
  });
});
