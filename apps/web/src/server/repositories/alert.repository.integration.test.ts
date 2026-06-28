import { it, expect } from 'vitest';
import type { PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { describeIntegration, withRollback } from '@/test/integration';
import * as repo from './alert.repository';

// alert.repository typed `Db = PrismaClient | TransactionClient`, so the tx
// passes straight through; no cast needed. Every fn is a plain query, so all
// run inside the rolled-back interactive tx. Prefix: `al-`.

const now = () => Date.now();

async function seedUser(tx: PrismaClient, over: { firstName?: string; status?: string } = {}) {
  const tag = randomUUID().slice(0, 8);
  return tx.user.create({
    data: {
      email: `al-${tag}@x.io`,
      username: `al-${tag}`,
      firstName: over.firstName ?? 'Al',
      lastName: 'User',
      status: over.status ?? 'active',
      softDelete: false,
      updatedAt: now(),
    },
  });
}

function createInput(userId: string, over: Partial<repo.CreateAlertInput> = {}): repo.CreateAlertInput {
  return {
    id: randomUUID(),
    userId,
    title: 'Title',
    content: 'Content',
    type: 1,
    priority: 1,
    scheduledAt: null,
    recipients: [],
    ...over,
  };
}

describeIntegration('alert.repository (integration)', () => {
  it('createAlert → findAlertById round-trip with recipients', async () => {
    await withRollback(async (tx) => {
      const u = await seedUser(tx as unknown as PrismaClient);
      const created = await repo.createAlert(tx, createInput(u.id, {
        title: 'Hello',
        recipients: [
          { recipientType: 'all', recipientId: null },
          { recipientType: 'user', recipientId: u.id },
        ],
      }));
      expect(created.title).toBe('Hello');
      expect(created.recipients).toHaveLength(2);

      const found = await repo.findAlertById(tx, created.id);
      expect(found).toMatchObject({ id: created.id, title: 'Hello', sent: false });
      expect(found!.recipients).toHaveLength(2);
    });
  });

  it('listAlerts honours search + sent filter, excludes soft-deleted, paginates', async () => {
    await withRollback(async (tx) => {
      const u = await seedUser(tx as unknown as PrismaClient);
      const a1 = await repo.createAlert(tx, createInput(u.id, { title: 'AlphaUniqAl', content: 'x' }));
      const a2 = await repo.createAlert(tx, createInput(u.id, { title: 'BetaAl', content: 'AlphaUniqAl-body' }));
      const gone = await repo.createAlert(tx, createInput(u.id, { title: 'AlphaUniqAl-gone', content: 'x' }));
      await repo.softDeleteAlert(tx, gone.id);

      // search matches title OR content; soft-deleted excluded.
      const res = await repo.listAlerts(tx, { limit: 20, search: 'AlphaUniqAl' });
      const ids = res.rows.map((r) => r.id);
      expect(ids).toContain(a1.id);
      expect(ids).toContain(a2.id);
      expect(ids).not.toContain(gone.id);

      // limit=1 → one page + a cursor.
      const pageOne = await repo.listAlerts(tx, { limit: 1, search: 'AlphaUniqAl' });
      expect(pageOne.rows).toHaveLength(1);
      expect(pageOne.nextCursor).toBeTruthy();
    });
  });

  it('updateAlert replaces recipients only when supplied', async () => {
    await withRollback(async (tx) => {
      const u = await seedUser(tx as unknown as PrismaClient);
      const a = await repo.createAlert(tx, createInput(u.id, {
        recipients: [{ recipientType: 'all', recipientId: null }],
      }));

      const renamed = await repo.updateAlert(tx, a.id, { title: 'Renamed' });
      expect(renamed.title).toBe('Renamed');
      expect(renamed.recipients).toHaveLength(1); // untouched

      const reset = await repo.updateAlert(tx, a.id, {
        recipients: [{ recipientType: 'user', recipientId: u.id }],
      });
      expect(reset.recipients).toEqual([{ recipientType: 'user', recipientId: u.id }]);
    });
  });

  it('softDeleteAlerts bulk-deletes and tryMarkAlertSent is an atomic single-winner claim', async () => {
    await withRollback(async (tx) => {
      const u = await seedUser(tx as unknown as PrismaClient);
      const a = await repo.createAlert(tx, createInput(u.id));
      const b = await repo.createAlert(tx, createInput(u.id));

      // first claim wins, second loses.
      expect(await repo.tryMarkAlertSent(tx, a.id)).toBe(1);
      expect(await repo.tryMarkAlertSent(tx, a.id)).toBe(0);

      expect(await repo.softDeleteAlerts(tx, [a.id, b.id])).toBe(2);
      expect(await repo.softDeleteAlerts(tx, [a.id, b.id])).toBe(0); // already deleted
      expect(await repo.findAlertById(tx, a.id)).toBeNull();
    });
  });

  it('markAlertRead / markAlertsRead upsert read receipts; upsertAlertUser is idempotent', async () => {
    await withRollback(async (tx) => {
      const u = await seedUser(tx as unknown as PrismaClient);
      const a = await repo.createAlert(tx, createInput(u.id));

      await repo.upsertAlertUser(tx, a.id, u.id); // pre-fan-out, unread
      let detail = await repo.findAlertById(tx, a.id);
      expect(detail!.alertUsers).toHaveLength(1);
      expect(detail!.alertUsers[0]!.readAt).toBeNull();

      await repo.markAlertRead(tx, a.id, u.id);
      detail = await repo.findAlertById(tx, a.id);
      expect(detail!.alertUsers).toHaveLength(1); // upsert, not duplicate
      expect(detail!.alertUsers[0]!.readAt).not.toBeNull();

      // markAlertsRead on a fresh alert with no prior receipt → creates read row.
      const a2 = await repo.createAlert(tx, createInput(u.id));
      await repo.markAlertsRead(tx, [a2.id], u.id);
      const d2 = await repo.findAlertById(tx, a2.id);
      expect(d2!.alertUsers[0]!.readAt).not.toBeNull();
    });
  });

  it('listAlertTemplates returns presets sorted by name', async () => {
    await withRollback(async (tx) => {
      await tx.alert_template.create({ data: { name: 'al-zeta', title: 'Z', content: 'c' } });
      await tx.alert_template.create({ data: { name: 'al-alpha', title: 'A', content: 'c' } });
      const rows = await repo.listAlertTemplates(tx);
      const names = rows.map((r) => r.name).filter((n) => n.startsWith('al-'));
      expect(names.indexOf('al-alpha')).toBeLessThan(names.indexOf('al-zeta'));
    });
  });

  it('recipient resolution: all / role / office / explicit id, active+non-deleted only', async () => {
    await withRollback(async (tx) => {
      const txc = tx as unknown as PrismaClient;
      const active = await seedUser(txc, { status: 'active' });
      const inactive = await seedUser(txc, { status: 'inactive' });
      const role = await tx.role.create({ data: { name: `al-role-${randomUUID().slice(0, 6)}`, updatedAt: now() } });
      const office = await tx.office.create({ data: { code: `al-of-${randomUUID().slice(0, 6)}`, name: 'O', updatedAt: now() } });
      await tx.role_mapping.create({ data: { roleId: role.id, userId: active.id, status: true, softDelete: false, updatedAt: now() } });
      await tx.user_office.create({ data: { officeId: office.id, userId: active.id, status: true, softDelete: false, updatedAt: now() } });

      const all = await repo.getAllActiveUserIds(tx);
      expect(all).toContain(active.id);
      expect(all).not.toContain(inactive.id);

      expect(await repo.getUserIdsForRoles(tx, [role.id])).toContain(active.id);
      expect(await repo.getUserIdsForRoles(tx, [])).toEqual([]);
      expect(await repo.getUserIdsForOffices(tx, [office.id])).toContain(active.id);

      // explicit-id filter drops the inactive one.
      const filtered = await repo.getActiveUserIds(tx, [active.id, inactive.id]);
      expect(filtered).toEqual([active.id]);

      const users = await repo.getUsersByIds(tx, [active.id]);
      expect(users[0]).toMatchObject({ id: active.id, email: active.email });
      expect(await repo.getUsersByIds(tx, [])).toEqual([]);
    });
  });
});
