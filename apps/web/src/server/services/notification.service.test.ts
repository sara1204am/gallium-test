import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as repo from '../repositories/notification.repository';

vi.mock('../repositories/notification.repository', () => ({
  countUnread: vi.fn(),
  createNotification: vi.fn(),
  listNotifications: vi.fn(),
  markAllRead: vi.fn(),
  markRead: vi.fn(),
}));

import {
  listNotificationsService,
  getUnreadCountService,
  markReadService,
  markAllReadService,
  createNotificationService,
} from './notification.service';
import { NotFoundError } from '../http/errors';

const ctx = {
  requestId: 'r1',
  ip: '127.0.0.1',
  prisma: {} as never,
  prismaReplica: null,
  redis: {} as never,
  qc: {} as never,
  logger: { info: vi.fn(), error: vi.fn(), child: () => ({ info: vi.fn() }) } as never,
  user: { id: 'u1', email: 'a@b.com', roles: ['user'], officeIds: [] },
};

const fakeNotification = {
  id: 'n1',
  userId: 'u1',
  title: 'Test',
  body: 'body',
  type: 1,
  link: null,
  read: false,
  createdAt: new Date(),
  readAt: null,
};

beforeEach(() => {
  for (const fn of Object.values(repo)) {
    if (typeof fn === 'function') vi.mocked(fn as ReturnType<typeof vi.fn>).mockReset();
  }
});

describe('notification.service', () => {
  it('listNotificationsService returns items', async () => {
    vi.mocked(repo.listNotifications).mockResolvedValue({
      items: [fakeNotification],
      total: 1,
      unreadCount: 1,
    } as never);
    const result = await listNotificationsService(ctx, 'u1', { limit: 10 });
    expect(result.items).toHaveLength(1);
    expect(result.unreadCount).toBe(1);
  });

  it('getUnreadCountService returns count', async () => {
    vi.mocked(repo.countUnread).mockResolvedValue(3 as never);
    const result = await getUnreadCountService(ctx, 'u1');
    expect(result.count).toBe(3);
  });

  it('markReadService throws NotFoundError when notification not found', async () => {
    vi.mocked(repo.markRead).mockResolvedValue({ count: 0 } as never);
    await expect(markReadService(ctx, 'u1', 'missing')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('markReadService returns id when found', async () => {
    vi.mocked(repo.markRead).mockResolvedValue({ count: 1 } as never);
    await expect(markReadService(ctx, 'u1', 'n1')).resolves.toMatchObject({ id: 'n1' });
  });

  it('markAllReadService returns updated count', async () => {
    vi.mocked(repo.markAllRead).mockResolvedValue({ count: 5 } as never);
    const result = await markAllReadService(ctx, 'u1');
    expect(result.updated).toBe(5);
  });

  it('createNotificationService returns DTO', async () => {
    vi.mocked(repo.createNotification).mockResolvedValue(fakeNotification as never);
    const result = await createNotificationService(ctx, {
      userId: 'u1',
      title: 'Test',
      body: 'body',
      type: 1,
    } as never);
    expect(result.id).toBe('n1');
  });
});
