// Top-up coverage for dms.service exports NOT exercised by dms.service.test.ts:
// bulkSoftDelete, updateMetadata, initVersionUpload, confirmVersionUpload,
// listVersions, getVersionDownloadUrl. Same harness (mock repo/acl/storage on a
// fake ctx); office-scope is a passthrough and the admin ctx resolves no scope.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as acl from '../auth/acl';
import * as repo from '../repositories/dms.repository';
import * as storageModule from '../storage';

vi.mock('../auth/acl', () => ({ enforce: vi.fn() }));

vi.mock('../repositories/office.repository', () => ({
  getOfficeIdsWithDescendants: vi.fn((_p: unknown, ids: string[]) => Promise.resolve(ids)),
}));

vi.mock('../repositories/dms.repository', () => ({
  createPending: vi.fn(),
  createPendingVersion: vi.fn(),
  findById: vi.fn(),
  findByIdIncludeDeleted: vi.fn(),
  findOwnedById: vi.fn(),
  findVersionById: vi.fn(),
  listAll: vi.fn(),
  listVersions: vi.fn(),
  logAccess: vi.fn(),
  markUploaded: vi.fn(),
  promoteVersion: vi.fn(),
  restoreDms: vi.fn(),
  softDeleteDms: vi.fn(),
  summarize: vi.fn(),
  updateMetadata: vi.fn(),
}));

vi.mock('../storage', () => ({
  storage: { presign: vi.fn(), exists: vi.fn() },
}));

// Configurable upload cap → 100 MB (mirrors the runtime default).
vi.mock('../system-settings/runtime', () => ({
  getRuntimeValue: vi.fn().mockResolvedValue(100),
}));

// Keep the embed enqueue out of the unit (the queue opens a Redis connection).
vi.mock('../env', () => ({ env: { QUEUE_EMBED_DMS_CHUNK_ENABLED: false } }));
vi.mock('../queues/embed-dms-chunk.queue', () => ({
  embedDmsChunkQueue: { add: vi.fn().mockResolvedValue(undefined) },
}));

import {
  bulkSoftDelete,
  updateMetadata,
  initVersionUpload,
  confirmVersionUpload,
  listVersions,
  getVersionDownloadUrl,
} from './dms.service';
import { BadRequestError, ForbiddenError, NotFoundError, ValidationError } from '../http/errors';

const loggerMock = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: () => ({ info: vi.fn() }) };

// Admin ctx (no office scope) — keeps office-scope resolution a no-op so these
// tests focus on the per-function logic, not the scoping already covered.
const ctx = {
  requestId: 'r1',
  ip: '127.0.0.1',
  prisma: {} as never,
  prismaReplica: null,
  redis: {} as never,
  qc: {} as never,
  logger: loggerMock as never,
  user: { id: 'u1', email: 'a@b.com', roles: ['admin'], officeIds: [] },
};
const roles = ['admin'];

const fakeDoc = {
  id: 'd1',
  name: 'doc',
  description: null,
  categoryCt: null,
  fileName: 'file.pdf',
  filePath: 'default/user/u1/uuid-file.pdf',
  fileMime: 'application/pdf',
  fileSize: BigInt(1024),
  scanStatus: 'CLEAN',
  model: 'user',
  modelId: 'u1',
  userId: 'u1',
  softDelete: false,
  createdAt: new Date(),
  version: 1,
  tags: [],
};

const fakeVersion = {
  id: 'v2',
  version: 2,
  fileName: 'file.pdf',
  filePath: 'default/user/u1/x-file.pdf',
  fileMime: 'application/pdf',
  fileSize: BigInt(2048),
  scanStatus: 'PENDING',
  createdAt: new Date(),
  userId: 'u1',
};

const validVersionInput = { fileName: 'file.pdf', fileMime: 'application/pdf', fileSize: 2048 };

beforeEach(() => {
  vi.mocked(acl.enforce).mockReset();
  for (const fn of Object.values(repo)) {
    if (typeof fn === 'function') vi.mocked(fn as ReturnType<typeof vi.fn>).mockReset();
  }
  vi.mocked(storageModule.storage.presign).mockReset();
  vi.mocked(storageModule.storage.exists).mockReset();
  vi.mocked(repo.logAccess).mockResolvedValue(undefined as never);
});

describe('dms.service — bulkSoftDelete', () => {
  it('throws ForbiddenError when write denied', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(bulkSoftDelete(ctx, roles, ['d1'])).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('partitions results into deleted + failed', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    // d1 resolves and deletes; d2 is missing → softDeleteDocument throws NotFound.
    vi.mocked(repo.findByIdIncludeDeleted).mockImplementation((_p: unknown, id: string) =>
      Promise.resolve(id === 'd1' ? (fakeDoc as never) : null),
    );
    vi.mocked(repo.softDeleteDms).mockResolvedValue({ id: 'd1' });
    const res = await bulkSoftDelete(ctx, roles, ['d1', 'd2']);
    expect(res.deleted).toEqual(['d1']);
    expect(res.failed).toEqual([{ id: 'd2', error: 'dms_not_found' }]);
  });
});

describe('dms.service — updateMetadata', () => {
  it('throws ForbiddenError when write denied', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(updateMetadata(ctx, roles, 'd1', { name: 'X' })).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('throws NotFoundError when the doc is missing or soft-deleted', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findByIdIncludeDeleted).mockResolvedValue({ ...fakeDoc, softDelete: true } as never);
    await expect(updateMetadata(ctx, roles, 'd1', { name: 'X' })).rejects.toBeInstanceOf(NotFoundError);
  });

  it('returns the updated detail DTO', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findByIdIncludeDeleted).mockResolvedValue(fakeDoc as never);
    vi.mocked(repo.updateMetadata).mockResolvedValue({ ...fakeDoc, name: 'Renamed' } as never);
    const res = await updateMetadata(ctx, roles, 'd1', { name: 'Renamed' });
    expect(res).toMatchObject({ id: 'd1', name: 'Renamed' });
  });
});

describe('dms.service — initVersionUpload', () => {
  it('throws ValidationError when file exceeds the cap', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    await expect(
      initVersionUpload(ctx, roles, 'u1', 'd1', { ...validVersionInput, fileSize: 200 * 1024 * 1024 }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it('throws ValidationError for an unsupported mime', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    await expect(
      initVersionUpload(ctx, roles, 'u1', 'd1', { ...validVersionInput, fileMime: 'executable/bin' }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it('throws NotFoundError when the parent doc is missing', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findByIdIncludeDeleted).mockResolvedValue(null);
    await expect(initVersionUpload(ctx, roles, 'u1', 'd1', validVersionInput)).rejects.toBeInstanceOf(
      NotFoundError,
    );
  });

  it('creates a pending version and returns the presigned upload URL', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findByIdIncludeDeleted).mockResolvedValue(fakeDoc as never);
    vi.mocked(repo.createPendingVersion).mockResolvedValue({ ...fakeVersion } as never);
    vi.mocked(storageModule.storage.presign).mockResolvedValue('https://upload.url');
    const res = await initVersionUpload(ctx, roles, 'u1', 'd1', validVersionInput);
    expect(res).toMatchObject({ versionId: 'v2', version: 2, uploadUrl: 'https://upload.url' });
    // Version number is parent.version + 1.
    expect(repo.createPendingVersion).toHaveBeenCalledWith(
      {},
      expect.objectContaining({ documentId: 'd1', version: 2 }),
    );
  });
});

describe('dms.service — confirmVersionUpload', () => {
  it('throws NotFoundError when the version is missing', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findByIdIncludeDeleted).mockResolvedValue(fakeDoc as never);
    vi.mocked(repo.findVersionById).mockResolvedValue(null);
    await expect(confirmVersionUpload(ctx, roles, 'u1', 'd1', 'v2')).rejects.toMatchObject({
      code: 'dms_version_not_found',
    });
  });

  it('throws BadRequestError when the version is not PENDING', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findByIdIncludeDeleted).mockResolvedValue(fakeDoc as never);
    vi.mocked(repo.findVersionById).mockResolvedValue({ ...fakeVersion, scanStatus: 'CLEAN' } as never);
    await expect(confirmVersionUpload(ctx, roles, 'u1', 'd1', 'v2')).rejects.toBeInstanceOf(BadRequestError);
  });

  it('throws BadRequestError when the uploaded object is absent in storage', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findByIdIncludeDeleted).mockResolvedValue(fakeDoc as never);
    vi.mocked(repo.findVersionById).mockResolvedValue(fakeVersion as never);
    vi.mocked(storageModule.storage.exists).mockResolvedValue(false);
    await expect(confirmVersionUpload(ctx, roles, 'u1', 'd1', 'v2')).rejects.toMatchObject({
      code: 'upload_not_found',
    });
  });

  it('promotes a clean version and returns scanStatus CLEAN', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findByIdIncludeDeleted).mockResolvedValue(fakeDoc as never);
    vi.mocked(repo.findVersionById).mockResolvedValue(fakeVersion as never);
    vi.mocked(storageModule.storage.exists).mockResolvedValue(true);
    vi.mocked(repo.promoteVersion).mockResolvedValue(undefined as never);
    const res = await confirmVersionUpload(ctx, roles, 'u1', 'd1', 'v2');
    expect(res).toEqual({ id: 'd1', version: 2, scanStatus: 'CLEAN' });
    expect(repo.promoteVersion).toHaveBeenCalled();
  });

  it('flags an eicar filename as INFECTED', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findByIdIncludeDeleted).mockResolvedValue(fakeDoc as never);
    vi.mocked(repo.findVersionById).mockResolvedValue({ ...fakeVersion, fileName: 'eicar.com' } as never);
    vi.mocked(storageModule.storage.exists).mockResolvedValue(true);
    vi.mocked(repo.promoteVersion).mockResolvedValue(undefined as never);
    const res = await confirmVersionUpload(ctx, roles, 'u1', 'd1', 'v2');
    expect(res.scanStatus).toBe('INFECTED');
  });
});

describe('dms.service — listVersions', () => {
  it('throws NotFoundError when the doc is missing', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findByIdIncludeDeleted).mockResolvedValue(null);
    await expect(listVersions(ctx, roles, 'd1')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('maps versions and flags the current one', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findByIdIncludeDeleted).mockResolvedValue({ ...fakeDoc, version: 2 } as never);
    vi.mocked(repo.listVersions).mockResolvedValue([
      { ...fakeVersion, version: 2, scanStatus: 'CLEAN' },
      { ...fakeVersion, id: 'v1', version: 1, scanStatus: 'CLEAN' },
    ] as never);
    const res = await listVersions(ctx, roles, 'd1');
    expect(res).toHaveLength(2);
    expect(res.find((v) => v.version === 2)?.isCurrent).toBe(true);
    expect(res.find((v) => v.version === 1)?.isCurrent).toBe(false);
  });
});

describe('dms.service — getVersionDownloadUrl', () => {
  it('throws NotFoundError when the version is missing', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findByIdIncludeDeleted).mockResolvedValue(fakeDoc as never);
    vi.mocked(repo.findVersionById).mockResolvedValue(null);
    await expect(getVersionDownloadUrl(ctx, roles, 'd1', 'v2')).rejects.toMatchObject({
      code: 'dms_version_not_found',
    });
  });

  it('forbids download of an INFECTED version', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findByIdIncludeDeleted).mockResolvedValue(fakeDoc as never);
    vi.mocked(repo.findVersionById).mockResolvedValue({ ...fakeVersion, scanStatus: 'INFECTED' } as never);
    await expect(getVersionDownloadUrl(ctx, roles, 'd1', 'v2')).rejects.toMatchObject({
      code: 'file_infected',
    });
  });

  it('returns a presigned URL for a clean version', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findByIdIncludeDeleted).mockResolvedValue(fakeDoc as never);
    vi.mocked(repo.findVersionById).mockResolvedValue({ ...fakeVersion, scanStatus: 'CLEAN' } as never);
    vi.mocked(storageModule.storage.presign).mockResolvedValue('https://dl.url');
    const res = await getVersionDownloadUrl(ctx, roles, 'd1', 'v2');
    expect(res).toMatchObject({ url: 'https://dl.url', fileName: 'file.pdf' });
  });
});
