import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as acl from '../auth/acl';
import * as repo from '../repositories/dms.repository';
import * as storageModule from '../storage';

vi.mock('../auth/acl', () => ({ enforce: vi.fn() }));

// office-scope's descendant expansion — passthrough (no descendants in fixtures).
vi.mock('../repositories/office.repository', () => ({
  getOfficeIdsWithDescendants: vi.fn((_p: unknown, ids: string[]) => Promise.resolve(ids)),
}));

vi.mock('../repositories/dms.repository', () => ({
  createPending: vi.fn(),
  findById: vi.fn(),
  findByIdIncludeDeleted: vi.fn(),
  findOwnedById: vi.fn(),
  listAll: vi.fn(),
  logAccess: vi.fn(),
  markUploaded: vi.fn(),
  restoreDms: vi.fn(),
  softDeleteDms: vi.fn(),
  summarize: vi.fn(),
}));

vi.mock('../storage', () => ({
  storage: {
    presign: vi.fn(),
    exists: vi.fn(),
  },
}));

import {
  listDmsService,
  summary,
  getDownloadUrl,
  initUpload,
  confirmUpload,
  softDeleteDocument,
  restoreDocument,
  getDetail,
} from './dms.service';
import { BadRequestError, ForbiddenError, NotFoundError, ValidationError } from '../http/errors';

const loggerMock = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: () => ({ info: vi.fn() }) };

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

const readRoles = ['admin'];
const writeRoles = ['admin'];
const adminRoles = ['admin'];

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
};

beforeEach(() => {
  vi.mocked(acl.enforce).mockReset();
  for (const fn of Object.values(repo)) {
    if (typeof fn === 'function') vi.mocked(fn as ReturnType<typeof vi.fn>).mockReset();
  }
  vi.mocked(storageModule.storage.presign).mockReset();
  vi.mocked(storageModule.storage.exists).mockReset();
  vi.mocked(repo.logAccess).mockResolvedValue(undefined as never);
});

describe('dms.service — read ACL', () => {
  it('list throws ForbiddenError when read denied', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(listDmsService(ctx as never, { limit: 10 })).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('list returns items when permitted', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.listAll).mockResolvedValue({ rows: [fakeDoc as never], total: 1 } as never);
    const result = await listDmsService(ctx as never, { limit: 10 });
    expect(result.total).toBe(1);
  });

  it('summary throws ForbiddenError when read denied', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(summary(ctx, readRoles)).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('getDownloadUrl throws NotFoundError when doc not found', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findById).mockResolvedValue(null);
    await expect(getDownloadUrl(ctx, readRoles, 'missing')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('getDownloadUrl returns presigned URL when found', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findById).mockResolvedValue(fakeDoc as never);
    vi.mocked(storageModule.storage.presign).mockResolvedValue('https://presigned.url');
    const result = await getDownloadUrl(ctx, readRoles, 'd1');
    expect(result.url).toBe('https://presigned.url');
  });
});

describe('dms.service — upload', () => {
  const validInput = {
    name: 'My File',
    fileName: 'file.pdf',
    fileMime: 'application/pdf',
    fileSize: 1024,
  };

  it('initUpload throws ForbiddenError when write denied', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(initUpload(ctx, writeRoles, 'u1', validInput)).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('initUpload throws ValidationError when file exceeds 100MB', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    const bigInput = { ...validInput, fileSize: 200 * 1024 * 1024 };
    await expect(initUpload(ctx, writeRoles, 'u1', bigInput)).rejects.toBeInstanceOf(ValidationError);
  });

  it('initUpload throws ValidationError for unsupported mime', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    const badMime = { ...validInput, fileMime: 'executable/bin' };
    await expect(initUpload(ctx, writeRoles, 'u1', badMime)).rejects.toBeInstanceOf(ValidationError);
  });

  it('initUpload returns upload URL when valid', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.createPending).mockResolvedValue({ ...fakeDoc, id: 'd2', filePath: 'default/user/u1/x-file.pdf' } as never);
    vi.mocked(storageModule.storage.presign).mockResolvedValue('https://upload.url');
    const result = await initUpload(ctx, writeRoles, 'u1', validInput);
    expect(result.uploadUrl).toBe('https://upload.url');
  });

  it('confirmUpload throws NotFoundError when document not owned', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findOwnedById).mockResolvedValue(null);
    await expect(confirmUpload(ctx, writeRoles, 'u1', 'missing')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('confirmUpload throws BadRequestError when not in PENDING state', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findOwnedById).mockResolvedValue({ ...fakeDoc, scanStatus: 'CLEAN' } as never);
    await expect(confirmUpload(ctx, writeRoles, 'u1', 'd1')).rejects.toBeInstanceOf(BadRequestError);
  });

  it('confirmUpload returns uploaded status when valid', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findOwnedById).mockResolvedValue({ ...fakeDoc, scanStatus: 'PENDING' } as never);
    vi.mocked(storageModule.storage.exists).mockResolvedValue(true);
    vi.mocked(repo.markUploaded).mockResolvedValue({ id: 'd1', filePath: 'key', scanStatus: 'CLEAN' });
    const result = await confirmUpload(ctx, writeRoles, 'u1', 'd1');
    expect(result.status).toBe('uploaded');
  });
});

describe('dms.service — delete / restore', () => {
  it('softDeleteDocument throws ForbiddenError when write denied', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(softDeleteDocument(ctx, writeRoles, 'd1')).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('softDeleteDocument throws NotFoundError when not found', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findByIdIncludeDeleted).mockResolvedValue(null);
    await expect(softDeleteDocument(ctx, writeRoles, 'missing')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('softDeleteDocument returns id when successful', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findByIdIncludeDeleted).mockResolvedValue(fakeDoc as never);
    vi.mocked(repo.softDeleteDms).mockResolvedValue({ id: 'd1' });
    const result = await softDeleteDocument(ctx, writeRoles, 'd1');
    expect(result.id).toBe('d1');
  });

  it('restoreDocument throws ForbiddenError when admin denied', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(restoreDocument(ctx, adminRoles, 'd1')).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('restoreDocument throws BadRequestError when doc is not deleted', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findByIdIncludeDeleted).mockResolvedValue({ ...fakeDoc, softDelete: false } as never);
    await expect(restoreDocument(ctx, adminRoles, 'd1')).rejects.toBeInstanceOf(BadRequestError);
  });
});

// ─── Cross-tenant isolation (multitenancy) ───────────────────────────────────
//
// A user from office o1 must never resolve a document in office o2 by id — a
// presigned S3 download URL handed out cross-tenant is a data exfiltration
// path. The repository applies the real `officeId IN (...)` filter; the
// `scopedFind*` stubs reproduce it so the service wiring is what is tested.

const docO1 = { ...fakeDoc, id: 'd1', officeId: 'o1' };
const docO2 = { ...fakeDoc, id: 'd-o2', officeId: 'o2' };

/** Casbin stub: caller has the action but is NOT an office admin (scoped). */
const scopedEnforce = (_roles: string[], _resource: string, action: string) =>
  Promise.resolve(action !== 'admin');

function pickScoped(id: string, opts?: { officeIds?: string[] }) {
  const row = id === 'd1' ? docO1 : id === 'd-o2' ? docO2 : null;
  if (!row) return null;
  if (opts?.officeIds && !opts.officeIds.includes(row.officeId)) return null;
  return row;
}
const scopedFindById = (_p: unknown, id: string, opts?: { officeIds?: string[] }) =>
  Promise.resolve(pickScoped(id, opts));

const ctxScoped = {
  ...ctx,
  user: { id: 'u1', email: 'a@b.com', roles: ['editor'], officeIds: ['o1'] },
};

describe('dms.service — cross-tenant isolation', () => {
  it('getDownloadUrl scopes the lookup to the caller offices', async () => {
    vi.mocked(acl.enforce).mockImplementation(scopedEnforce);
    vi.mocked(repo.findById).mockImplementation(scopedFindById as never);
    vi.mocked(storageModule.storage.presign).mockResolvedValue('https://u');
    await getDownloadUrl(ctxScoped, ['editor'], 'd1');
    expect(repo.findById).toHaveBeenCalledWith(
      {},
      'd1',
      expect.objectContaining({ officeIds: ['o1'] }),
    );
  });

  it('getDownloadUrl — a document in another office is 404, not an IDOR leak', async () => {
    vi.mocked(acl.enforce).mockImplementation(scopedEnforce);
    vi.mocked(repo.findById).mockImplementation(scopedFindById as never);
    await expect(getDownloadUrl(ctxScoped, ['editor'], 'd-o2')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('admin bypasses office scope (cross-office download allowed)', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true); // admin: every enforce passes
    vi.mocked(repo.findById).mockImplementation(scopedFindById as never);
    vi.mocked(storageModule.storage.presign).mockResolvedValue('https://u');
    await expect(getDownloadUrl(ctx, readRoles, 'd-o2')).resolves.toMatchObject({ url: 'https://u' });
  });

  it('list scopes the query to the caller offices', async () => {
    vi.mocked(acl.enforce).mockImplementation(scopedEnforce);
    vi.mocked(repo.listAll).mockResolvedValue({ rows: [], total: 0 } as never);
    await listDmsService(ctxScoped as never, { limit: 10 });
    expect(repo.listAll).toHaveBeenCalledWith(
      ctxScoped.prisma,
      expect.objectContaining({
        filters: expect.objectContaining({ officeIds: ['o1'] }),
      }),
    );
  });

  it('getDetail — a document in another office is 404', async () => {
    vi.mocked(acl.enforce).mockImplementation(scopedEnforce);
    vi.mocked(repo.findByIdIncludeDeleted).mockImplementation(scopedFindById as never);
    await expect(getDetail(ctxScoped, ['editor'], 'd-o2')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('softDeleteDocument — a document in another office is 404', async () => {
    vi.mocked(acl.enforce).mockImplementation(scopedEnforce);
    vi.mocked(repo.findByIdIncludeDeleted).mockImplementation(scopedFindById as never);
    await expect(softDeleteDocument(ctxScoped, ['editor'], 'd-o2')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('initUpload stamps the uploader office onto the new document', async () => {
    vi.mocked(acl.enforce).mockImplementation(scopedEnforce);
    vi.mocked(repo.createPending).mockResolvedValue({ ...fakeDoc, id: 'd2', filePath: 'k' } as never);
    vi.mocked(storageModule.storage.presign).mockResolvedValue('https://up');
    await initUpload(ctxScoped, ['editor'], 'u1', {
      name: 'F', fileName: 'f.pdf', fileMime: 'application/pdf', fileSize: 1024,
    });
    expect(repo.createPending).toHaveBeenCalledWith(
      {},
      expect.objectContaining({ officeId: 'o1' }),
    );
  });
});
