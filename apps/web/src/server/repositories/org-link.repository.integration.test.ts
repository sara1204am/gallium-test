import { describe, it, expect } from 'vitest';
import { describeIntegration, withRollback } from '@/test/integration';
import * as repo from './org-link.repository';
import type { LinkDef } from './org-link.repository';

// Exercise the dynamic-delegate org-link repo against a real DB using the
// center↔service join (parents: `center`, `service`). `tx` from withRollback is
// a `Prisma.TransactionClient`, which matches the repo's `Tx` param directly.
const CENTER_SERVICE: LinkDef = {
  delegate: 'center_service',
  parentKey: 'centerId',
  childKey: 'serviceId',
};

// `code` is VarChar(16) on both parents; keep seeded codes short. Rollback
// isolates each test so the same short codes are safe across cases.
async function seedCenter(tx: Parameters<Parameters<typeof withRollback>[0]>[0], code: string) {
  return tx.center.create({ data: { code, name: 'C' } });
}
async function seedService(tx: Parameters<Parameters<typeof withRollback>[0]>[0], code: string) {
  return tx.service.create({ data: { code, name: 'S' } });
}

describeIntegration('org-link.repository (integration)', () => {
  it('createLink → findExisting / findByParent round-trip', async () => {
    await withRollback(async (tx) => {
      const center = await seedCenter(tx, 'ol-c1');
      const service = await seedService(tx, 'ol-s1');

      const created = await repo.createLink(tx, CENTER_SERVICE, center.id, service.id, 0);
      expect(created.id).toBeTruthy();
      expect(created.status).toBe(true);
      expect(created.softDelete).toBe(false);

      const found = await repo.findExisting(tx, CENTER_SERVICE, center.id, service.id);
      expect(found).toMatchObject({ id: created.id });

      const list = await repo.findByParent(tx, CENTER_SERVICE, center.id);
      expect(list.map((r) => r.id)).toContain(created.id);
    });
  });

  it('findExisting returns null when no link exists', async () => {
    await withRollback(async (tx) => {
      const center = await seedCenter(tx, 'ol-c2');
      const service = await seedService(tx, 'ol-s2');
      expect(await repo.findExisting(tx, CENTER_SERVICE, center.id, service.id)).toBeNull();
    });
  });

  it('nextSortOrder starts at 0 and increments past the max', async () => {
    await withRollback(async (tx) => {
      const center = await seedCenter(tx, 'ol-c3');
      const s1 = await seedService(tx, 'ol-s3a');
      const s2 = await seedService(tx, 'ol-s3b');

      expect(await repo.nextSortOrder(tx, CENTER_SERVICE, center.id)).toBe(0);
      await repo.createLink(tx, CENTER_SERVICE, center.id, s1.id, 0);
      await repo.createLink(tx, CENTER_SERVICE, center.id, s2.id, 5);
      expect(await repo.nextSortOrder(tx, CENTER_SERVICE, center.id)).toBe(6);
    });
  });

  it('findByParent excludes soft-deleted links and orders by sortOrder', async () => {
    await withRollback(async (tx) => {
      const center = await seedCenter(tx, 'ol-c4');
      const s1 = await seedService(tx, 'ol-s4a');
      const s2 = await seedService(tx, 'ol-s4b');
      const link1 = await repo.createLink(tx, CENTER_SERVICE, center.id, s1.id, 1);
      const link2 = await repo.createLink(tx, CENTER_SERVICE, center.id, s2.id, 0);

      // Soft-delete link1 via toggle(enabled=false).
      await repo.toggle(tx, CENTER_SERVICE, link1.id, false);

      const list = await repo.findByParent(tx, CENTER_SERVICE, center.id);
      expect(list.map((r) => r.id)).toEqual([link2.id]); // link1 hidden, sorted by sortOrder
    });
  });

  it('toggle(false) soft-deletes, toggle(true) / reactivate restore', async () => {
    await withRollback(async (tx) => {
      const center = await seedCenter(tx, 'ol-c5');
      const service = await seedService(tx, 'ol-s5');
      const link = await repo.createLink(tx, CENTER_SERVICE, center.id, service.id, 0);

      const off = await repo.toggle(tx, CENTER_SERVICE, link.id, false);
      expect(off).toMatchObject({ softDelete: true, status: false });

      const on = await repo.toggle(tx, CENTER_SERVICE, link.id, true);
      expect(on).toMatchObject({ softDelete: false, status: true });

      // reactivate clears softDelete + sets status independently of toggle.
      await repo.toggle(tx, CENTER_SERVICE, link.id, false);
      const re = await repo.reactivate(tx, CENTER_SERVICE, link.id);
      expect(re).toMatchObject({ softDelete: false, status: true });
    });
  });

  // `reorder` opens its own `tx.$transaction([...])`, which can't nest inside
  // the rollback interactive transaction — it's covered in the service unit test
  // (mocked repo) instead. See .claude/rules/testing.md.
});
