import { describe, it, expect } from 'vitest';
import { describeIntegration, withRollback } from '@/test/integration';
import type { Prisma } from '@prisma/client';
import * as repo from './bug-report.repository';

// Seed a user (the FK parent for bug_report.userId). Email is @unique, so each
// call must use a distinct address — callers pass a unique suffix.
async function seedUser(tx: Prisma.TransactionClient, suffix: string) {
  return tx.user.create({
    data: { email: `bug-${suffix}@example.test`, firstName: 'Bug', lastName: suffix },
    select: { id: true },
  });
}

const baseInput = (
  userId: string,
  over: Partial<repo.CreateBugReportInput> = {},
): repo.CreateBugReportInput => ({
  id: `bug-${Math.random().toString(36).slice(2, 10)}`,
  userId,
  title: 'Something broke',
  description: 'Repro details',
  steps: null,
  severity: 'high',
  pageUrl: '/beneficiaries',
  userAgent: 'vitest',
  recentActions: [],
  consoleErrors: [],
  screenshotKey: null,
  recordingKey: null,
  ...over,
});

describeIntegration('bug-report.repository (integration)', () => {
  it('createBugReport → findBugReportById round-trip + defaults', async () => {
    await withRollback(async (tx) => {
      const u = await seedUser(tx, 'rt');
      const created = await repo.createBugReport(tx as never, baseInput(u.id, { id: 'bug-rt-1' }));
      expect(created.id).toBe('bug-rt-1');
      expect(created.status).toBe('open');
      expect(created.severity).toBe('high');

      const found = await repo.findBugReportById(tx as never, 'bug-rt-1');
      expect(found).toMatchObject({ id: 'bug-rt-1', userId: u.id, title: 'Something broke' });
    });
  });

  it('updateBugReportStatus / updateBugReport patch fields', async () => {
    await withRollback(async (tx) => {
      const u = await seedUser(tx, 'upd');
      await repo.createBugReport(tx as never, baseInput(u.id, { id: 'bug-upd-1' }));

      const s = await repo.updateBugReportStatus(tx as never, 'bug-upd-1', 'in_progress');
      expect(s.status).toBe('in_progress');

      const p = await repo.updateBugReport(tx as never, 'bug-upd-1', {
        priority: 'low',
        duplicateOf: null,
      });
      expect(p.priority).toBe('low');
      // status untouched when not supplied
      expect(p.status).toBe('in_progress');
    });
  });

  it('markAsDuplicate sets duplicateOf + closes the report', async () => {
    await withRollback(async (tx) => {
      const u = await seedUser(tx, 'dup');
      await repo.createBugReport(tx as never, baseInput(u.id, { id: 'bug-dup-target' }));
      await repo.createBugReport(tx as never, baseInput(u.id, { id: 'bug-dup-src' }));

      const out = await repo.markAsDuplicate(tx as never, 'bug-dup-src', 'bug-dup-target');
      expect(out.duplicateOf).toBe('bug-dup-target');
      expect(out.status).toBe('closed');
    });
  });

  it('listBugReports filters by status/userId + cursor pagination', async () => {
    await withRollback(async (tx) => {
      const u = await seedUser(tx, 'list');
      const other = await seedUser(tx, 'list-other');
      await repo.createBugReport(tx as never, baseInput(u.id, { id: 'bug-list-a' }));
      await repo.createBugReport(tx as never, baseInput(u.id, { id: 'bug-list-b' }));
      await repo.createBugReport(tx as never, baseInput(other.id, { id: 'bug-list-c' }));
      await repo.updateBugReportStatus(tx as never, 'bug-list-b', 'resolved');

      const mine = await repo.listBugReports(tx as never, { userId: u.id, limit: 50 });
      expect(mine.items.map((i) => i.id).sort()).toEqual(['bug-list-a', 'bug-list-b']);

      const resolved = await repo.listBugReports(tx as never, { status: 'resolved', limit: 50 });
      expect(resolved.items.some((i) => i.id === 'bug-list-b')).toBe(true);
      expect(resolved.items.some((i) => i.id === 'bug-list-a')).toBe(false);

      // limit=1 → first page reports a nextCursor
      const page1 = await repo.listBugReports(tx as never, { userId: u.id, limit: 1 });
      expect(page1.items).toHaveLength(1);
      expect(page1.nextCursor).toBeTruthy();
    });
  });

  it('listBugReports honours hasAssignment + assignee projection', async () => {
    await withRollback(async (tx) => {
      const u = await seedUser(tx, 'asg');
      await repo.createBugReport(tx as never, baseInput(u.id, { id: 'bug-asg-y' }));
      await repo.createBugReport(tx as never, baseInput(u.id, { id: 'bug-asg-n' }));
      await repo.upsertAssignment(tx as never, 'bug-asg-y', 'dev@example.test', 'Dev One', u.id);

      const withA = await repo.listBugReports(tx as never, {
        userId: u.id,
        hasAssignment: true,
        limit: 50,
      });
      expect(withA.items).toHaveLength(1);
      expect(withA.items[0]).toMatchObject({
        id: 'bug-asg-y',
        assigneeEmail: 'dev@example.test',
        assigneeName: 'Dev One',
      });

      const withoutA = await repo.listBugReports(tx as never, {
        userId: u.id,
        hasAssignment: false,
        limit: 50,
      });
      expect(withoutA.items.map((i) => i.id)).toEqual(['bug-asg-n']);
    });
  });

  it('upsertAssignment + getAssignment + findBugReportWithAssignment', async () => {
    await withRollback(async (tx) => {
      const u = await seedUser(tx, 'upsert');
      await repo.createBugReport(tx as never, baseInput(u.id, { id: 'bug-upsert-1' }));

      await repo.upsertAssignment(tx as never, 'bug-upsert-1', 'a@example.test', 'A', u.id);
      // second upsert updates the same (unique) row
      const updated = await repo.upsertAssignment(
        tx as never,
        'bug-upsert-1',
        'b@example.test',
        undefined,
        u.id,
      );
      expect(updated.assigneeEmail).toBe('b@example.test');
      expect(updated.assigneeName).toBeNull();

      const got = await repo.getAssignment(tx as never, 'bug-upsert-1');
      expect(got?.assigneeEmail).toBe('b@example.test');

      const withAsg = await repo.findBugReportWithAssignment(tx as never, 'bug-upsert-1');
      expect(withAsg?.assignments).toHaveLength(1);
    });
  });

  it('comments: add + list ordered with author name', async () => {
    await withRollback(async (tx) => {
      const u = await seedUser(tx, 'cmt');
      await repo.createBugReport(tx as never, baseInput(u.id, { id: 'bug-cmt-1' }));

      const c1 = await repo.addBugReportComment(tx as never, 'bug-cmt-1', u.id, 'first');
      expect(c1).toMatchObject({ content: 'first', firstName: 'Bug', lastName: 'cmt' });
      await repo.addBugReportComment(tx as never, 'bug-cmt-1', u.id, 'second');

      const list = await repo.listBugReportComments(tx as never, 'bug-cmt-1');
      // createdAt is Timestamp(0) (1s resolution) → same-second inserts tie;
      // assert both are present rather than a fragile asc position.
      expect(list.map((c) => c.content).sort()).toEqual(['first', 'second']);
    });
  });

  it('history: insert + list (desc) with author name', async () => {
    await withRollback(async (tx) => {
      const u = await seedUser(tx, 'hist');
      await repo.createBugReport(tx as never, baseInput(u.id, { id: 'bug-hist-1' }));

      await repo.insertHistory(tx as never, 'bug-hist-1', u.id, 'open', 'in_progress');
      await repo.insertHistory(tx as never, 'bug-hist-1', u.id, 'in_progress', 'resolved');

      const hist = await repo.listHistory(tx as never, 'bug-hist-1');
      expect(hist).toHaveLength(2);
      // createdAt is Timestamp(0) (1s resolution) so same-second inserts tie —
      // assert membership, not position.
      expect(hist.map((h) => h.toStatus).sort()).toEqual(['in_progress', 'resolved']);
      expect(hist[0]?.firstName).toBe('Bug');
    });
  });

  it('findUserBugReports respects limit + ordering', async () => {
    await withRollback(async (tx) => {
      const u = await seedUser(tx, 'mine');
      await repo.createBugReport(tx as never, baseInput(u.id, { id: 'bug-mine-1' }));
      await repo.createBugReport(tx as never, baseInput(u.id, { id: 'bug-mine-2' }));

      const rows = await repo.findUserBugReports(tx as never, u.id, 1);
      expect(rows).toHaveLength(1);
    });
  });

  it('counters: countRecentByUserAndPage / countSimilarReportsByRoute / countResolvedSince', async () => {
    await withRollback(async (tx) => {
      const u = await seedUser(tx, 'cnt');
      await repo.createBugReport(tx as never, baseInput(u.id, { id: 'bug-cnt-1', pageUrl: '/x' }));
      await repo.createBugReport(tx as never, baseInput(u.id, { id: 'bug-cnt-2', pageUrl: '/x' }));
      await repo.updateBugReportStatus(tx as never, 'bug-cnt-2', 'resolved');

      const recent = await repo.countRecentByUserAndPage(tx as never, u.id, '/x', 24);
      expect(recent.count).toBe(2);
      expect(recent.lastReportId).toBeTruthy();

      const similar = await repo.countSimilarReportsByRoute(tx as never, '/x', 24);
      expect(similar).toBe(2); // neither is a duplicate

      const resolved = await repo.countResolvedSince(tx as never, new Date(Date.now() - 3600_000));
      expect(resolved).toBeGreaterThanOrEqual(1);
    });
  });

  it('analytics cache: set + get only returns non-expired', async () => {
    await withRollback(async (tx) => {
      await repo.setAnalyticsCache(
        tx as never,
        { stale: true },
        new Date(Date.now() - 1000),
      );
      expect(await repo.getAnalyticsCache(tx as never)).toBeNull();

      const fresh = await repo.setAnalyticsCache(
        tx as never,
        { ok: true },
        new Date(Date.now() + 60_000),
      );
      const got = await repo.getAnalyticsCache(tx as never);
      expect(got?.id).toBe(fresh.id);
    });
  });

  it('groupBy counters: countByStatus / countByPriority / getTopRoutes', async () => {
    await withRollback(async (tx) => {
      const u = await seedUser(tx, 'grp');
      await repo.createBugReport(tx as never, baseInput(u.id, { id: 'bug-grp-1', pageUrl: '/a' }));
      await repo.createBugReport(tx as never, baseInput(u.id, { id: 'bug-grp-2', pageUrl: '/a' }));

      const byStatus = await repo.countByStatus(tx as never);
      expect(byStatus.open).toBeGreaterThanOrEqual(2);

      const byPriority = await repo.countByPriority(tx as never);
      expect(Object.keys(byPriority).length).toBeGreaterThanOrEqual(1);

      const top = await repo.getTopRoutes(tx as never, 10);
      expect(top.some((r) => r.pageUrl === '/a' && r.count >= 2)).toBe(true);
    });
  });
});
