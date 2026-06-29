import { beforeEach, describe, expect, it, vi } from 'vitest';
import { storage } from '../storage';
import * as sysLog from '../repositories/system-log.repository';
import * as actors from './_actors';

vi.mock('../storage', () => ({
  storage: { put: vi.fn(), presign: vi.fn() },
}));
vi.mock('../repositories/system-log.repository', () => ({ writeAppLog: vi.fn() }));
vi.mock('./_actors', () => ({ resolveLogActors: vi.fn() }));

import { purgeLogsService, listDeletionArchivesService } from './log-purge.service';
import type { RequestContext } from '../http/context';
import { BadRequestError, ForbiddenError } from '../http/errors';
import type { LogPurgeBody } from '../http/schemas/logs';

// A model delegate stub: count/findMany/deleteMany all driven from one config.
function makeModelDelegate(count: number, rows: unknown[], delCount: number) {
  return {
    count: vi.fn().mockResolvedValue(count),
    findMany: vi.fn().mockResolvedValue(rows),
    deleteMany: vi.fn().mockResolvedValue({ count: delCount }),
  };
}

function makeCtx(roles: string[], delegate = makeModelDelegate(0, [], 0)) {
  return {
    requestId: 'r1',
    ip: '127.0.0.1',
    prisma: {
      system_log: delegate,
      log_deletion_archive: { create: vi.fn().mockResolvedValue({}), findMany: vi.fn() },
      user: { findMany: vi.fn().mockResolvedValue([]) },
    } as never,
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } as never,
    user: { id: 'u1', email: 'a@b.com', roles, officeIds: ['o1'] },
  } as unknown as RequestContext;
}

const body = (over: Partial<LogPurgeBody> = {}): LogPurgeBody =>
  ({
    model: 'system_log',
    from: '2026-01-01T00:00:00.000Z',
    to: '2026-02-01T00:00:00.000Z',
    reason: 'cleanup',
    fileName: 'jan-purge',
    ...over,
  }) as unknown as LogPurgeBody;

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(storage.presign).mockResolvedValue('https://signed/url');
  vi.mocked(storage.put).mockResolvedValue(undefined as never);
});

describe('purgeLogsService — authorization & validation', () => {
  it('throws ForbiddenError for a non-super_admin', async () => {
    await expect(purgeLogsService(makeCtx(['admin']), body())).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('throws BadRequestError when from > to', async () => {
    await expect(
      purgeLogsService(makeCtx(['super_admin']), body({ from: '2026-03-01T00:00:00.000Z' })),
    ).rejects.toMatchObject({ constructor: BadRequestError, code: 'invalid_range' });
  });

  it('throws no_rows_in_range when nothing matches', async () => {
    const ctx = makeCtx(['super_admin'], makeModelDelegate(0, [], 0));
    await expect(purgeLogsService(ctx, body())).rejects.toMatchObject({ code: 'no_rows_in_range' });
  });

  it('throws range_too_large above the 50k cap', async () => {
    const ctx = makeCtx(['super_admin'], makeModelDelegate(50_001, [], 0));
    await expect(purgeLogsService(ctx, body())).rejects.toMatchObject({ code: 'range_too_large' });
  });
});

describe('purgeLogsService — happy path', () => {
  it('archives FIRST, then deletes, records the registry row, app-logs, and presigns', async () => {
    const rows = [{ id: '1', createdAt: new Date() }, { id: '2', createdAt: new Date() }];
    const delegate = makeModelDelegate(2, rows, 2);
    const ctx = makeCtx(['super_admin'], delegate);

    const res = await purgeLogsService(ctx, body({ fileName: 'jan-purge' }));

    expect(res).toMatchObject({
      deletedCount: 2,
      fileName: 'jan-purge.json',
      archiveKey: 'log-archives/system_log/jan-purge.json',
      downloadUrl: 'https://signed/url',
    });
    // put before deleteMany — archive must exist before rows are removed.
    expect(vi.mocked(storage.put).mock.invocationCallOrder[0]!).toBeLessThan(
      delegate.deleteMany.mock.invocationCallOrder[0]!,
    );
    expect(ctx.prisma.log_deletion_archive.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ model: 'system_log', deletedCount: 2, deletedById: 'u1' }),
      }),
    );
    expect(sysLog.writeAppLog).toHaveBeenCalledWith(
      ctx.prisma,
      expect.objectContaining({ actionType: 'log_purge', level: 'warn' }),
    );
  });

  it('sanitizes the file name (traversal stripped, .json appended)', async () => {
    const delegate = makeModelDelegate(1, [{ id: '1' }], 1);
    const ctx = makeCtx(['super_admin'], delegate);
    const res = await purgeLogsService(ctx, body({ fileName: '../../etc/passwd' }));
    expect(res.fileName).not.toContain('/');
    expect(res.fileName).not.toContain('..');
    expect(res.fileName.endsWith('.json')).toBe(true);
  });

  it('does NOT delete when the archive write fails', async () => {
    const delegate = makeModelDelegate(1, [{ id: '1' }], 1);
    const ctx = makeCtx(['super_admin'], delegate);
    vi.mocked(storage.put).mockRejectedValue(new Error('s3 down'));
    await expect(purgeLogsService(ctx, body())).rejects.toThrow('s3 down');
    expect(delegate.deleteMany).not.toHaveBeenCalled();
  });
});

describe('listDeletionArchivesService', () => {
  it('throws ForbiddenError for a non-super_admin', async () => {
    await expect(listDeletionArchivesService(makeCtx(['admin']))).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('lists archives with a fresh presigned URL and resolved actor', async () => {
    const ctx = makeCtx(['super_admin']);
    vi.mocked(ctx.prisma.log_deletion_archive.findMany).mockResolvedValue([
      {
        id: 'arch-1', model: 'system_log', fromDate: new Date('2026-01-01'),
        toDate: new Date('2026-02-01'), deletedCount: 5, fileName: 'jan.json',
        reason: 'cleanup', createdAt: new Date('2026-02-02'),
        deletedById: 'u1', archiveKey: 'log-archives/system_log/jan.json',
      },
    ] as never);
    vi.mocked(actors.resolveLogActors).mockResolvedValue(
      new Map([['u1', { id: 'u1', name: 'Ana', email: 'a@b.com' }]]),
    );

    const { items } = await listDeletionArchivesService(ctx, { model: 'system_log', limit: 10 });
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      id: 'arch-1', deletedCount: 5, downloadUrl: 'https://signed/url',
      actor: { id: 'u1', name: 'Ana' },
    });
    expect(ctx.prisma.log_deletion_archive.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { model: 'system_log' }, take: 10 }),
    );
  });

  it('clamps limit into [1,200] and applies no model filter when omitted', async () => {
    const ctx = makeCtx(['super_admin']);
    vi.mocked(ctx.prisma.log_deletion_archive.findMany).mockResolvedValue([] as never);
    vi.mocked(actors.resolveLogActors).mockResolvedValue(new Map());
    await listDeletionArchivesService(ctx, { limit: 9999 });
    expect(ctx.prisma.log_deletion_archive.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: undefined, take: 200 }),
    );
  });
});
