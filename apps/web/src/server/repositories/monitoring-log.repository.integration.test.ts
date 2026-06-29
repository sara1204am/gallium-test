import { describe, it, expect } from 'vitest';
import { describeIntegration, withRollback } from '@/test/integration';
import type { Prisma, PrismaClient } from '@prisma/client';
import * as repo from './monitoring-log.repository';

// Repo list fns are typed `prisma: PrismaClient`; the rolled-back `tx` exposes the
// same models → cast. Distinct prefix `mon-` keeps fixtures unique per file.
const asDb = (tx: Prisma.TransactionClient) => tx as unknown as PrismaClient;

async function seedUser(tx: Prisma.TransactionClient, suffix: string) {
  return tx.user.create({
    data: { email: `mon-${suffix}@example.test`, firstName: 'Mon', lastName: suffix },
    select: { id: true },
  });
}

describeIntegration('monitoring-log.repository (integration)', () => {
  // ─── Auth (user_login_log) — no FK on userId ────────────────────────────────
  it('listAuthLogs: keyset shape, filters, excludes archived', async () => {
    await withRollback(async (tx) => {
      await tx.user_login_log.createMany({
        data: [
          { userId: 'mon-auth-u', ip: '1.1.1.1', status: 'ACTIVE', actionType: 'LOGIN' },
          { userId: 'mon-auth-u', ip: '1.1.1.1', status: 'FAILED', actionType: 'LOGIN' },
          { userId: 'mon-auth-other', ip: '2.2.2.2', status: 'ACTIVE', actionType: 'LOGIN' },
          { userId: 'mon-auth-u', ip: '1.1.1.1', status: 'ACTIVE', isArchived: true },
        ],
      });

      const byUser = await repo.listAuthLogs(asDb(tx), { limit: 50, userId: 'mon-auth-u' });
      // 3 for the user, but the archived one is filtered out → 2.
      expect(byUser.rows.every((r) => r.userId === 'mon-auth-u' && !r.isArchived)).toBe(true);
      expect(byUser.rows).toHaveLength(2);
      expect(byUser.total).toBe(2);

      const failed = await repo.listAuthLogs(asDb(tx), { limit: 50, userId: 'mon-auth-u', status: 'FAILED' });
      expect(failed.rows.map((r) => r.status)).toEqual(['FAILED']);

      // limit=1 with 2 rows → nextCursor present.
      const page1 = await repo.listAuthLogs(asDb(tx), { limit: 1, userId: 'mon-auth-u' });
      expect(page1.rows).toHaveLength(1);
      expect(page1.nextCursor).toBeTruthy();
    });
  });

  // ─── DMS (dms_log) — FK userId → user (Restrict) ────────────────────────────
  it('listDmsLogs: filter by model + actionType, excludes archived', async () => {
    await withRollback(async (tx) => {
      const u = await seedUser(tx, 'dms');
      await tx.dms_log.createMany({
        data: [
          { userId: u.id, ipAddress: '1.1.1.1', documentId: 'd1', actionType: 'VIEW', model: 'beneficiary', modelId: 'm1' },
          { userId: u.id, ipAddress: '1.1.1.1', documentId: 'd2', actionType: 'DELETE', model: 'beneficiary', modelId: 'm1' },
          { userId: u.id, ipAddress: '1.1.1.1', documentId: 'd3', actionType: 'VIEW', model: 'office', modelId: 'm2' },
          { userId: u.id, ipAddress: '1.1.1.1', documentId: 'd4', actionType: 'VIEW', model: 'beneficiary', modelId: 'm1', isArchived: true },
        ],
      });

      const res = await repo.listDmsLogs(asDb(tx), { limit: 50, model: 'beneficiary', actionType: 'VIEW' });
      expect(res.rows).toHaveLength(1);
      expect(res.rows[0]).toMatchObject({ documentId: 'd1' });
      expect(res.total).toBe(1);
    });
  });

  // ─── AI usage (ai_prompt_log) — no FK ───────────────────────────────────────
  it('listAiUsageLogs: filter by feature + surface + status', async () => {
    await withRollback(async (tx) => {
      await tx.ai_prompt_log.createMany({
        data: [
          { feature: 'mon-suggest', surface: 'web', model: 'claude', status: 'ok' },
          { feature: 'mon-suggest', surface: 'portal', model: 'claude', status: 'error' },
          { feature: 'mon-chat', surface: 'web', model: 'claude', status: 'ok' },
        ],
      });

      const res = await repo.listAiUsageLogs(asDb(tx), { limit: 50, feature: 'mon-suggest', surface: 'web' });
      expect(res.rows).toHaveLength(1);
      expect(res.rows[0]).toMatchObject({ surface: 'web', status: 'ok' });

      const errored = await repo.listAiUsageLogs(asDb(tx), { limit: 50, feature: 'mon-suggest', status: 'error' });
      expect(errored.rows.map((r) => r.surface)).toEqual(['portal']);
    });
  });

  // ─── Comms (comms_log) — FK contactId → address_book (Cascade) ──────────────
  it('listCommsLogs: filter by direction + actionType', async () => {
    await withRollback(async (tx) => {
      const c = await tx.address_book.create({
        data: { firstName: 'Mon', lastName: 'Contact', createdBy: 'mon-admin' },
        select: { id: true },
      });
      await tx.comms_log.createMany({
        data: [
          { contactId: c.id, userId: 'mon-u', actionType: 'email', direction: 'out' },
          { contactId: c.id, userId: 'mon-u', actionType: 'sms', direction: 'in' },
        ],
      });

      const out = await repo.listCommsLogs(asDb(tx), { limit: 50, direction: 'out' });
      expect(out.rows.every((r) => r.direction === 'out')).toBe(true);
      expect(out.rows.some((r) => r.actionType === 'email')).toBe(true);
    });
  });

  // ─── Library (library_log) — FK libraryId → library (Cascade) ───────────────
  it('listLibraryLogs: filter by actionType', async () => {
    await withRollback(async (tx) => {
      const lib = await tx.library.create({
        data: { name: 'Mon Lib', type: 'document', createdBy: 'mon-admin' },
        select: { id: true },
      });
      await tx.library_log.createMany({
        data: [
          { libraryId: lib.id, userId: 'mon-u', actionType: 'view' },
          { libraryId: lib.id, userId: 'mon-u', actionType: 'download' },
        ],
      });

      const views = await repo.listLibraryLogs(asDb(tx), { limit: 50, actionType: 'view' });
      expect(views.rows).toHaveLength(1);
      expect(views.rows[0]?.actionType).toBe('view');
    });
  });

  // ─── Anonymizer (anonymizer_log) — no FK ────────────────────────────────────
  it('listAnonymizerLogs: filter by status + entityType', async () => {
    await withRollback(async (tx) => {
      await tx.anonymizer_log.createMany({
        data: [
          { entityType: 'beneficiary', entityId: 'e1', requestedBy: 'mon-admin', status: 'DONE', fieldsRedacted: [] },
          { entityType: 'beneficiary', entityId: 'e2', requestedBy: 'mon-admin', status: 'FAILED', fieldsRedacted: [] },
          { entityType: 'user', entityId: 'e3', requestedBy: 'mon-admin', status: 'DONE', fieldsRedacted: [] },
        ],
      });

      const res = await repo.listAnonymizerLogs(asDb(tx), { limit: 50, status: 'DONE', entityType: 'beneficiary' });
      expect(res.rows).toHaveLength(1);
      expect(res.rows[0]).toMatchObject({ entityId: 'e1' });
    });
  });

  // ─── Retention (retention_audit_log) — FK policyId, keyset on ranAt ──────────
  it('listRetentionLogs: filter by policyId, includes policy label', async () => {
    await withRollback(async (tx) => {
      const policy = await tx.retention_policy.create({
        data: { model: 'beneficiary', label: 'Mon Policy', days: 30, createdBy: 'mon-admin' },
        select: { id: true },
      });
      await tx.retention_audit_log.createMany({
        data: [
          { policyId: policy.id, deletedCount: 5, thresholdAt: new Date() },
          { policyId: policy.id, deletedCount: 2, thresholdAt: new Date() },
        ],
      });

      const res = await repo.listRetentionLogs(asDb(tx), { limit: 50, policyId: policy.id });
      expect(res.rows).toHaveLength(2);
      expect(res.total).toBe(2);
      // include: { policy: { select: { label } } }
      expect((res.rows[0] as { policy?: { label: string } }).policy?.label).toBe('Mon Policy');
    });
  });
});
