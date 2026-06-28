import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as acl from '../auth/acl';
import * as actors from './_actors';
import * as repo from '../repositories/monitoring-log.repository';

vi.mock('../auth/acl', () => ({ enforce: vi.fn() }));
vi.mock('./_actors', () => ({ resolveLogActors: vi.fn() }));
vi.mock('../repositories/monitoring-log.repository', () => ({
  listAuthLogs: vi.fn(),
  listDmsLogs: vi.fn(),
  listAiUsageLogs: vi.fn(),
  listCommsLogs: vi.fn(),
  listLibraryLogs: vi.fn(),
  listAnonymizerLogs: vi.fn(),
  listRetentionLogs: vi.fn(),
}));

import {
  listAuthLogsService,
  listDmsLogsService,
  listAiUsageLogsService,
  listCommsLogsService,
  listLibraryLogsService,
  listAnonymizerLogsService,
  listRetentionLogsService,
} from './monitoring-log.service';
import type { RequestContext } from '../http/context';
import { ForbiddenError } from '../http/errors';

const ctx = {
  requestId: 'r1',
  prisma: { _tag: 'prisma' } as never,
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } as never,
  user: { id: 'u1', email: 'a@b.com', roles: ['admin'], officeIds: ['o1'] },
} as unknown as RequestContext;

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(acl.enforce).mockResolvedValue(true);
  vi.mocked(actors.resolveLogActors).mockResolvedValue(
    new Map([['u1', { id: 'u1', name: 'Ana', email: 'a@b.com' }]]),
  );
});

const page = (rows: unknown[], extra: Record<string, unknown> = {}) =>
  ({ rows, nextCursor: 'next', total: rows.length, ...extra }) as never;

// Each list service shares the same guard + actor-enrichment shape. Drive them
// through one table so a regression in any one is caught.
const userIdServices = [
  { name: 'listAuthLogsService', fn: listAuthLogsService, mock: repo.listAuthLogs },
  { name: 'listDmsLogsService', fn: listDmsLogsService, mock: repo.listDmsLogs },
  { name: 'listAiUsageLogsService', fn: listAiUsageLogsService, mock: repo.listAiUsageLogs },
  { name: 'listCommsLogsService', fn: listCommsLogsService, mock: repo.listCommsLogs },
  { name: 'listLibraryLogsService', fn: listLibraryLogsService, mock: repo.listLibraryLogs },
] as const;

describe('monitoring-log.service — read authorization', () => {
  for (const { name, fn } of userIdServices) {
    it(`${name} throws ForbiddenError when log:* read is denied`, async () => {
      vi.mocked(acl.enforce).mockResolvedValue(false);
      await expect(fn(ctx, { limit: 10 } as never)).rejects.toBeInstanceOf(ForbiddenError);
    });
  }

  it('listAnonymizerLogsService throws ForbiddenError when denied', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(listAnonymizerLogsService(ctx, { limit: 10 })).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('listRetentionLogsService throws ForbiddenError when denied', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(listRetentionLogsService(ctx, { limit: 10 })).rejects.toBeInstanceOf(ForbiddenError);
  });
});

describe('monitoring-log.service — userId-keyed services', () => {
  for (const { name, fn, mock } of userIdServices) {
    it(`${name} enriches rows with the resolved actor and passes through paging`, async () => {
      vi.mocked(mock).mockResolvedValue(page([{ id: 'l1', userId: 'u1' }, { id: 'l2', userId: null }]));
      const res = await fn(ctx, { limit: 10, from: '2026-01-01', to: '2026-02-01' } as never);
      expect(res.rows[0]).toMatchObject({ id: 'l1', actor: { id: 'u1', name: 'Ana' } });
      expect(res.rows[1]).toMatchObject({ id: 'l2', actor: null });
      expect(res.nextCursor).toBe('next');
      expect(res.total).toBe(2);
    });

    it(`${name} coerces from/to to Date for the repository`, async () => {
      vi.mocked(mock).mockResolvedValue(page([]));
      await fn(ctx, { limit: 10, from: '2026-01-01', to: '2026-02-01' } as never);
      const arg = vi.mocked(mock).mock.calls[0]![1] as { from?: Date; to?: Date };
      expect(arg.from).toBeInstanceOf(Date);
      expect(arg.to).toBeInstanceOf(Date);
    });

    it(`${name} leaves from/to undefined when absent`, async () => {
      vi.mocked(mock).mockResolvedValue(page([]));
      await fn(ctx, { limit: 10 } as never);
      const arg = vi.mocked(mock).mock.calls[0]![1] as { from?: Date; to?: Date };
      expect(arg.from).toBeUndefined();
      expect(arg.to).toBeUndefined();
    });
  }
});

describe('monitoring-log.service — listAnonymizerLogsService', () => {
  it('resolves the actor from requestedBy (not userId)', async () => {
    vi.mocked(repo.listAnonymizerLogs).mockResolvedValue(
      page([{ id: 'a1', requestedBy: 'u1' }, { id: 'a2', requestedBy: null }]),
    );
    const res = await listAnonymizerLogsService(ctx, { limit: 10 });
    expect(actors.resolveLogActors).toHaveBeenCalledWith(ctx.prisma, ['u1', null]);
    expect(res.rows[0]).toMatchObject({ id: 'a1', actor: { id: 'u1' } });
    expect(res.rows[1]).toMatchObject({ id: 'a2', actor: null });
  });
});

describe('monitoring-log.service — listRetentionLogsService', () => {
  it('returns the repository page verbatim (no actor resolution)', async () => {
    vi.mocked(repo.listRetentionLogs).mockResolvedValue(page([{ id: 'r1' }]));
    const res = await listRetentionLogsService(ctx, { limit: 10, from: '2026-01-01' });
    expect(res).toMatchObject({ rows: [{ id: 'r1' }], total: 1 });
    expect(actors.resolveLogActors).not.toHaveBeenCalled();
    const arg = vi.mocked(repo.listRetentionLogs).mock.calls[0]![1] as { from?: Date };
    expect(arg.from).toBeInstanceOf(Date);
  });
});
