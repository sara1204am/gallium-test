import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as acl from '../auth/acl';
import * as repo from '../repositories/system-log.repository';

vi.mock('../auth/acl', () => ({ enforce: vi.fn() }));

vi.mock('../repositories/system-log.repository', () => ({
  listSystemLogs: vi.fn(),
  listAuditLogs: vi.fn(),
  listAppLogs: vi.fn(),
}));

import {
  listSystemLogsService,
  listAuditLogsService,
  listAppLogsService,
} from './system-log.service';
import { ForbiddenError } from '../http/errors';

const ctx = {
  requestId: 'r1',
  ip: '127.0.0.1',
  prisma: {} as never,
  prismaReplica: null,
  redis: {} as never,
  qc: {} as never,
  logger: { info: vi.fn(), error: vi.fn(), child: () => ({ info: vi.fn() }) } as never,
  user: { id: 'u1', email: 'a@b.com', roles: ['admin'], officeIds: [] },
};

beforeEach(() => {
  vi.mocked(acl.enforce).mockReset();
  for (const fn of Object.values(repo)) {
    if (typeof fn === 'function') vi.mocked(fn as ReturnType<typeof vi.fn>).mockReset();
  }
});

describe('system-log.service — ACL', () => {
  it('listSystemLogsService throws ForbiddenError when read denied', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(listSystemLogsService(ctx, { limit: 10 })).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('listSystemLogsService returns logs when permitted', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.listSystemLogs).mockResolvedValue({ rows: [], nextCursor: null } as never);
    await expect(listSystemLogsService(ctx, { limit: 10 })).resolves.toBeDefined();
  });

  it('listAuditLogsService throws ForbiddenError when read denied', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(listAuditLogsService(ctx, { limit: 10 })).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('listAuditLogsService returns logs when permitted', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.listAuditLogs).mockResolvedValue({ rows: [], nextCursor: null } as never);
    await expect(listAuditLogsService(ctx, { limit: 10 })).resolves.toBeDefined();
  });

  it('listAppLogsService throws ForbiddenError when read denied', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(listAppLogsService(ctx, { limit: 10 })).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('listAppLogsService returns logs when permitted', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.listAppLogs).mockResolvedValue({ rows: [], nextCursor: null } as never);
    await expect(listAppLogsService(ctx, { limit: 10 })).resolves.toBeDefined();
  });
});
