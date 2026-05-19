import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as acl from '../auth/acl';
import * as repo from '../repositories/alert.repository';

vi.mock('../auth/acl', () => ({ enforce: vi.fn() }));

vi.mock('../repositories/alert.repository', () => ({
  listAlerts: vi.fn(),
  findAlertById: vi.fn(),
  createAlert: vi.fn(),
  softDeleteAlert: vi.fn(),
  upsertAlertUser: vi.fn(),
  markAlertRead: vi.fn(),
  listUserAlerts: vi.fn(),
}));

import {
  listAlertsService,
  getAlertService,
  createAlertService,
  deleteAlertService,
  markReadService,
  listMyAlertsService,
} from './alert.service';
import { ForbiddenError, NotFoundError } from '../http/errors';

const ctx = {
  requestId: 'r1',
  ip: '127.0.0.1',
  prisma: {} as never,
  prismaReplica: null,
  redis: {} as never,
  qc: {} as never,
  logger: { info: vi.fn(), error: vi.fn(), child: () => ({ info: vi.fn() }) } as never,
  user: { id: 'u1', email: 'a@b.com', roles: ['admin'], officeIds: ['o1'] },
};

const fakeAlert = {
  id: 'a1',
  title: 'Test alert',
  content: 'body',
  priority: 1,
  type: 1,
  recipients: [],
  scheduledAt: null,
  sent: false,
  softDelete: false,
  userId: 'u1',
  createdAt: new Date(),
  createdBy: { id: 'u1', firstName: null, lastName: null, email: null },
  alertUsers: [],
} as unknown as import('../repositories/alert.repository').AlertRow;

const createInput = {
  title: 'T',
  content: 'C',
  priority: 1,
  type: 1,
  recipients: [{ type: 'all' as const }],
};

beforeEach(() => {
  vi.mocked(acl.enforce).mockReset();
  for (const fn of Object.values(repo)) {
    if (typeof fn === 'function') vi.mocked(fn as ReturnType<typeof vi.fn>).mockReset();
  }
});

describe('alert.service — read ACL', () => {
  it('listAlertsService throws ForbiddenError when read denied', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(listAlertsService(ctx, { limit: 10 })).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('listAlertsService returns alerts when permitted', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.listAlerts).mockResolvedValue({ rows: [fakeAlert], nextCursor: null });
    const result = await listAlertsService(ctx, { limit: 10 });
    expect(result.rows).toHaveLength(1);
  });

  it('getAlertService throws ForbiddenError when read denied', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(getAlertService(ctx, 'a1')).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('getAlertService throws NotFoundError when not found', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findAlertById).mockResolvedValue(null);
    await expect(getAlertService(ctx, 'missing')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('getAlertService returns alert when found and permitted', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findAlertById).mockResolvedValue(fakeAlert);
    await expect(getAlertService(ctx, 'a1')).resolves.toMatchObject({ id: 'a1' });
  });
});

describe('alert.service — write ACL', () => {
  it('createAlertService throws ForbiddenError when write denied', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(createAlertService(ctx, createInput)).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('deleteAlertService throws ForbiddenError when write denied', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(deleteAlertService(ctx, 'a1')).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('deleteAlertService throws NotFoundError when not found', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findAlertById).mockResolvedValue(null);
    await expect(deleteAlertService(ctx, 'missing')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('deleteAlertService soft-deletes when permitted and found', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findAlertById).mockResolvedValue(fakeAlert);
    vi.mocked(repo.softDeleteAlert).mockResolvedValue(undefined);
    await expect(deleteAlertService(ctx, 'a1')).resolves.toBeUndefined();
  });
});

describe('alert.service — markRead / listMy', () => {
  it('markReadService throws NotFoundError when alert not found', async () => {
    vi.mocked(repo.findAlertById).mockResolvedValue(null);
    await expect(markReadService(ctx, 'missing')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('markReadService succeeds when alert found', async () => {
    vi.mocked(repo.findAlertById).mockResolvedValue(fakeAlert);
    vi.mocked(repo.markAlertRead).mockResolvedValue(undefined as never);
    await expect(markReadService(ctx, 'a1')).resolves.toBeUndefined();
  });

  it('listMyAlertsService returns alerts', async () => {
    vi.mocked(repo.listUserAlerts).mockResolvedValue({ rows: [], nextCursor: null });
    await expect(listMyAlertsService(ctx, { limit: 10 })).resolves.toBeDefined();
  });
});
