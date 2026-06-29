import { it, expect } from 'vitest';
import type { PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import type { DashboardConfig, DashboardLayout } from '@ga10/shared';
import { describeIntegration, withRollback, testPrisma } from '@/test/integration';
import * as repo from './dashboard.repository';

// dashboard.repository typed `Db = PrismaClient | TransactionClient`, so the tx
// passes through for every fn EXCEPT `reorder`, which opens its OWN
// `$transaction` (can't nest in an interactive tx). reorder is exercised on the
// real `testPrisma` with finally-cleanup. Prefix: `db-`.

const asDb = (tx: unknown) => tx as unknown as PrismaClient;
const CONFIG: DashboardConfig = { columns: 3, density: 'comfortable' };
const widget = () => ({ id: randomUUID(), type: 'custom' as const, size: 'M' as const, config: {} });

async function seedUser(tx: PrismaClient) {
  const tag = randomUUID().slice(0, 8);
  return tx.user.create({
    data: { email: `db-${tag}@x.io`, username: `db-${tag}`, firstName: 'Db', lastName: 'U', status: 'active', softDelete: false, updatedAt: Date.now() },
  });
}

function input(over: Partial<repo.CreateDashboardInput> = {}): repo.CreateDashboardInput {
  return { name: 'Dash', isDefault: false, sortOrder: 0, config: CONFIG, layout: [], ...over };
}

describeIntegration('dashboard.repository (integration)', () => {
  it('create → findOwned / listByUser / countByUser, IDOR-scoped by owner', async () => {
    await withRollback(async (tx) => {
      const owner = await seedUser(asDb(tx));
      const other = await seedUser(asDb(tx));
      const d = await repo.create(tx, owner.id, input({ name: 'Mine', sortOrder: 0 }));
      expect(d).toMatchObject({ name: 'Mine', sortOrder: 0, isDefault: false });

      expect(await repo.findOwned(tx, owner.id, d.id)).toMatchObject({ id: d.id });
      expect(await repo.findOwned(tx, other.id, d.id)).toBeNull(); // not owned → IDOR guard
      expect(await repo.countByUser(tx, owner.id)).toBe(1);
      expect((await repo.listByUser(tx, owner.id)).map((r) => r.id)).toEqual([d.id]);
    });
  });

  it('listByUser orders by sortOrder and excludes soft-deleted', async () => {
    await withRollback(async (tx) => {
      const u = await seedUser(asDb(tx));
      const a = await repo.create(tx, u.id, input({ name: 'A', sortOrder: 2 }));
      const b = await repo.create(tx, u.id, input({ name: 'B', sortOrder: 0 }));
      const c = await repo.create(tx, u.id, input({ name: 'C', sortOrder: 1 }));
      expect(await repo.softDeleteById(tx, u.id, c.id)).toBe(1);

      const rows = await repo.listByUser(tx, u.id);
      expect(rows.map((r) => r.id)).toEqual([b.id, a.id]); // sortOrder asc, c hidden
      expect(await repo.findOwned(tx, u.id, c.id)).toBeNull();
      expect(await repo.softDeleteById(tx, u.id, c.id)).toBe(0); // already gone
    });
  });

  it('patch updates supplied fields only, ownership-scoped', async () => {
    await withRollback(async (tx) => {
      const owner = await seedUser(asDb(tx));
      const other = await seedUser(asDb(tx));
      const d = await repo.create(tx, owner.id, input({ name: 'Orig' }));

      const layout: DashboardLayout = [widget()];
      const patched = await repo.patch(tx, owner.id, d.id, { name: 'New', layout });
      expect(patched).toMatchObject({ name: 'New' });
      expect(patched!.layout).toHaveLength(1);

      expect(await repo.patch(tx, other.id, d.id, { name: 'Hax' })).toBeNull(); // not owned
      expect(await repo.patch(tx, owner.id, randomUUID(), { name: 'X' })).toBeNull(); // missing
    });
  });

  it('duplicate deep-copies with " (copy)" name, re-minted widget ids, appended sortOrder', async () => {
    await withRollback(async (tx) => {
      const u = await seedUser(asDb(tx));
      const w = widget();
      const src = await repo.create(tx, u.id, input({ name: 'Src', sortOrder: 0, layout: [w] }));

      const copy = await repo.duplicate(tx, u.id, src.id);
      expect(copy).toMatchObject({ name: 'Src (copy)', isDefault: false, sortOrder: 1 });
      expect(copy!.layout).toHaveLength(1);
      expect(copy!.layout[0]!.id).not.toBe(w.id); // re-minted
      expect(await repo.duplicate(tx, u.id, randomUUID())).toBeNull();
    });
  });

  it('toDto falls back to safe defaults for a legacy/garbage config+layout row', async () => {
    await withRollback(async (tx) => {
      const u = await seedUser(asDb(tx));
      // Write a row with shapes that fail the Zod parse on read.
      await tx.dashboard.create({
        data: {
          id: randomUUID(),
          userId: u.id,
          name: 'Legacy',
          isDefault: false,
          sortOrder: 0,
          config: { bogus: true } as object,
          layout: { columns: 3, rows: [] } as object, // non-array → must fall back to []
          softDelete: false,
          updatedAt: Date.now(),
        },
      });
      const [row] = await repo.listByUser(tx, u.id);
      expect(row!.config).toEqual({ columns: 3, density: 'comfortable' });
      expect(row!.layout).toEqual([]);
    });
  });

  // reorder opens its own $transaction → can't nest in withRollback. Run on the
  // real client and clean up the user (FK-cascades the dashboards) in finally.
  it('reorder rewrites sortOrder = array index, owner-scoped', async () => {
    const u = await seedUser(testPrisma);
    try {
      const a = await repo.create(testPrisma, u.id, input({ name: 'ra', sortOrder: 0 }));
      const b = await repo.create(testPrisma, u.id, input({ name: 'rb', sortOrder: 1 }));
      const c = await repo.create(testPrisma, u.id, input({ name: 'rc', sortOrder: 2 }));

      await repo.reorder(testPrisma, u.id, [c.id, a.id, b.id]);
      const rows = await repo.listByUser(testPrisma, u.id);
      expect(rows.map((r) => r.id)).toEqual([c.id, a.id, b.id]); // c=0, a=1, b=2
    } finally {
      await testPrisma.user.delete({ where: { id: u.id } });
    }
  });
});
