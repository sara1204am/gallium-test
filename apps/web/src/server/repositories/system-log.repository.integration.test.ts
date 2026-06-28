import { describe, it, expect } from 'vitest';
import { describeIntegration, withRollback } from '@/test/integration';
import type { Prisma, PrismaClient } from '@prisma/client';
import * as repo from './system-log.repository';

// Repo fns are typed `prisma: PrismaClient`; the rolled-back `tx` exposes the same
// models → cast. Distinct prefix `syslog-` keeps fixtures unique per file.
const asDb = (tx: Prisma.TransactionClient) => tx as unknown as PrismaClient;

async function seedUser(tx: Prisma.TransactionClient, suffix: string) {
  return tx.user.create({
    data: { email: `syslog-${suffix}@example.test`, firstName: 'Sys', lastName: suffix },
    select: { id: true },
  });
}

describeIntegration('system-log.repository (integration)', () => {
  // ─── system_log (no FK) ─────────────────────────────────────────────────────
  it('writeSystemLog → listSystemLogs round-trip + filters', async () => {
    await withRollback(async (tx) => {
      await repo.writeSystemLog(asDb(tx), {
        userId: 'syslog-u',
        endpoint: '/api/beneficiaries',
        statusCode: 200,
        method: 'GET',
        actionType: 'API_REQUEST',
      });
      await repo.writeSystemLog(asDb(tx), {
        userId: 'syslog-u',
        endpoint: '/api/offices',
        statusCode: 500,
        actionType: 'API_REQUEST',
      });

      const all = await repo.listSystemLogs(asDb(tx), { limit: 50, userId: 'syslog-u' });
      expect(all.rows).toHaveLength(2);
      expect(all.total).toBe(2);

      // endpoint uses `contains`.
      const ben = await repo.listSystemLogs(asDb(tx), { limit: 50, userId: 'syslog-u', endpoint: 'beneficiaries' });
      expect(ben.rows).toHaveLength(1);
      expect(ben.rows[0]).toMatchObject({ statusCode: 200 });

      const errs = await repo.listSystemLogs(asDb(tx), { limit: 50, userId: 'syslog-u', statusCode: 500 });
      expect(errs.rows.map((r) => r.endpoint)).toEqual(['/api/offices']);
    });
  });

  it('listSystemLogs excludes archived + paginates via cursor', async () => {
    await withRollback(async (tx) => {
      await tx.system_log.createMany({
        data: [
          { userId: 'syslog-p', endpoint: '/a', isArchived: false },
          { userId: 'syslog-p', endpoint: '/b', isArchived: false },
          { userId: 'syslog-p', endpoint: '/c', isArchived: true },
        ],
      });
      const res = await repo.listSystemLogs(asDb(tx), { limit: 1, userId: 'syslog-p' });
      expect(res.rows).toHaveLength(1);
      expect(res.total).toBe(2); // archived excluded
      expect(res.nextCursor).toBeTruthy();
    });
  });

  // ─── audit_access_log (FK adminUserId → user) via listKeyset toolkit ────────
  it('listAuditLogs: filter by userId/logType + projection', async () => {
    await withRollback(async (tx) => {
      const u = await seedUser(tx, 'audit');
      await tx.audit_access_log.createMany({
        data: [
          { adminUserId: u.id, logType: 'SEARCH', searchCriteria: { q: 'x' }, resultCount: 3, ipAddress: '1.1.1.1' },
          { adminUserId: u.id, logType: 'EXPORT', searchCriteria: {}, resultCount: 0, ipAddress: '1.1.1.1' },
        ],
      });

      const mine = await repo.listAuditLogs(asDb(tx), { filters: { userId: u.id }, limit: 50 });
      expect(mine.rows).toHaveLength(2);
      expect(mine.total).toBe(2);

      const search = await repo.listAuditLogs(asDb(tx), { filters: { logType: 'SEARCH' }, limit: 50 });
      expect(search.rows.every((r) => r.logType === 'SEARCH')).toBe(true);
      expect(search.rows[0]).toMatchObject({ adminUserId: u.id, resultCount: 3 });
    });
  });

  // ─── unified_application_log (no FK) ────────────────────────────────────────
  it('writeAppLog → listAppLogs round-trip + filters by module/level', async () => {
    await withRollback(async (tx) => {
      await repo.writeAppLog(asDb(tx), {
        userId: 'syslog-app',
        module: 'sync',
        actionType: 'REPLAY',
        level: 'warn',
        metadata: { count: 2 },
      });
      await repo.writeAppLog(asDb(tx), {
        userId: 'syslog-app',
        module: 'auth',
        actionType: 'LOGIN',
        level: 'info',
      });

      const all = await repo.listAppLogs(asDb(tx), { limit: 50, userId: 'syslog-app' });
      expect(all.rows).toHaveLength(2);

      const syncWarn = await repo.listAppLogs(asDb(tx), { limit: 50, module: 'sync', level: 'warn' });
      expect(syncWarn.rows).toHaveLength(1);
      expect(syncWarn.rows[0]).toMatchObject({ actionType: 'REPLAY' });
    });
  });
});
