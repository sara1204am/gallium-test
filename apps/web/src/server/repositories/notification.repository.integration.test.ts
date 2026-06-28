import { it, expect, afterEach } from 'vitest';
import { describeIntegration, testPrisma, HAS_TEST_DB } from '@/test/integration';
import * as repo from './notification.repository';

// ponytail: listNotifications runs its OWN prisma.$transaction([...]), which
// cannot nest inside withRollback's interactive tx. So these tests hit the real
// testPrisma directly and clean up by deleting the seeded user in afterEach
// (notification has onDelete: Cascade on user → notifications vanish too).
const now = () => Date.now();
const userIds: string[] = [];

async function seedUser(): Promise<string> {
  const u = await testPrisma.user.create({ data: { firstName: 'Notif', lastName: 'User', updatedAt: now() } });
  userIds.push(u.id);
  return u.id;
}

afterEach(async () => {
  if (!HAS_TEST_DB) return;
  while (userIds.length) {
    const id = userIds.pop()!;
    await testPrisma.user.delete({ where: { id } }).catch(() => {});
  }
});

describeIntegration('notification.repository (integration)', () => {
  it('createNotification applies defaults + countUnread', async () => {
    const userId = await seedUser();
    const n = await repo.createNotification(testPrisma, { userId, title: 'Hi', body: 'There' });
    expect(n).toMatchObject({ title: 'Hi', body: 'There', type: 1, link: null, read: false });
    expect(await repo.countUnread(testPrisma, userId)).toBe(1);

    await repo.createNotification(testPrisma, { userId, title: 'T2', body: 'B2', type: 5, link: '/x' });
    expect(await repo.countUnread(testPrisma, userId)).toBe(2);
  });

  it('listNotifications: desc by createdAt, totals, unreadOnly filter, cursor paging', async () => {
    const userId = await seedUser();
    // Create three with distinct createdAt so ordering is deterministic.
    const ids: string[] = [];
    for (let i = 0; i < 3; i++) {
      const n = await repo.createNotification(testPrisma, { userId, title: `N${i}`, body: 'b' });
      ids.push(n.id);
      // Force a strictly increasing createdAt.
      await testPrisma.notification.update({
        where: { id: n.id },
        data: { createdAt: new Date(Date.UTC(2026, 0, 1 + i)) },
      });
    }
    const first = await repo.listNotifications(testPrisma, { userId, limit: 10 });
    expect(first.total).toBe(3);
    expect(first.unreadCount).toBe(3);
    // desc by createdAt → newest (last seeded) first.
    expect(first.items[0]!.id).toBe(ids[2]);
    expect(first.items[2]!.id).toBe(ids[0]);

    // Cursor (id < cursor) + limit paging shape.
    const page = await repo.listNotifications(testPrisma, { userId, limit: 1 });
    expect(page.items).toHaveLength(1);
    const next = await repo.listNotifications(testPrisma, { userId, limit: 5, cursor: page.items[0]!.id });
    expect(next.items.every((n) => n.id < page.items[0]!.id)).toBe(true);

    // unreadOnly hides read rows.
    await repo.markRead(testPrisma, ids[0]!, userId);
    const unread = await repo.listNotifications(testPrisma, { userId, limit: 10, unreadOnly: true });
    expect(unread.items.some((n) => n.id === ids[0])).toBe(false);
    expect(unread.unreadCount).toBe(2);
    expect(unread.total).toBe(2); // total reflects the unreadOnly where
  });

  it('markRead scopes to (id,userId); markAllRead clears the rest', async () => {
    const userId = await seedUser();
    const other = await seedUser();
    const mine = await repo.createNotification(testPrisma, { userId, title: 'M', body: 'b' });
    const theirs = await repo.createNotification(testPrisma, { userId: other, title: 'O', body: 'b' });

    // Wrong user → no-op.
    const noop = await repo.markRead(testPrisma, mine.id, other);
    expect(noop.count).toBe(0);
    expect(await repo.countUnread(testPrisma, userId)).toBe(1);

    const ok = await repo.markRead(testPrisma, mine.id, userId);
    expect(ok.count).toBe(1);
    expect(await repo.countUnread(testPrisma, userId)).toBe(0);

    // markAllRead only touches the given user.
    await repo.createNotification(testPrisma, { userId, title: 'M2', body: 'b' });
    await repo.markAllRead(testPrisma, userId);
    expect(await repo.countUnread(testPrisma, userId)).toBe(0);
    expect(await repo.countUnread(testPrisma, other)).toBe(1); // theirs untouched
    expect(theirs.read).toBe(false);
  });
});
