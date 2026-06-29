import { describe, it, expect } from 'vitest';
import { describeIntegration, withRollback } from '@/test/integration';
import type { Prisma, PrismaClient } from '@prisma/client';
import * as repo from './anonymizer-preset.repository';

// Repo fns take `Tx = PrismaClient | Prisma.TransactionClient`, so the rolled-back
// `tx` is accepted as-is. No FK parents: `createdBy` is a plain varchar (audit only).
const asDb = (tx: Prisma.TransactionClient) => tx as unknown as PrismaClient;

describeIntegration('anonymizer-preset.repository (integration)', () => {
  it('createPreset → getPreset/listPresets round-trip + ISO date mapping', async () => {
    await withRollback(async (tx) => {
      const created = await repo.createPreset(asDb(tx), {
        name: 'apre-name',
        description: 'desc',
        rule: 'person.fullName',
        icon: 'user',
        createdBy: 'apre-admin',
      });
      expect(created.id).toBeTruthy();
      expect(typeof created.createdAt).toBe('string'); // toDto → ISO string

      const got = await repo.getPreset(asDb(tx), created.id);
      expect(got).toMatchObject({ name: 'apre-name', rule: 'person.fullName', icon: 'user' });

      const list = await repo.listPresets(asDb(tx));
      expect(list.some((p) => p.id === created.id)).toBe(true);
    });
  });

  it('getPreset returns null for a missing id', async () => {
    await withRollback(async (tx) => {
      expect(await repo.getPreset(asDb(tx), 'apre-missing')).toBeNull();
    });
  });

  it('getPresetsByIds maps only the requested ids ([] → empty map)', async () => {
    await withRollback(async (tx) => {
      const a = await repo.createPreset(asDb(tx), { name: 'apre-a', rule: 'r.a', createdBy: 'x' });
      const b = await repo.createPreset(asDb(tx), { name: 'apre-b', rule: 'r.b', createdBy: 'x' });

      const map = await repo.getPresetsByIds(asDb(tx), [a.id, b.id, 'apre-nope']);
      expect(map.size).toBe(2);
      expect(map.get(a.id)?.name).toBe('apre-a');

      expect((await repo.getPresetsByIds(asDb(tx), [])).size).toBe(0);
    });
  });

  it('updatePreset patches only supplied fields', async () => {
    await withRollback(async (tx) => {
      const p = await repo.createPreset(asDb(tx), {
        name: 'apre-upd',
        description: 'orig',
        rule: 'r.orig',
        createdBy: 'x',
      });
      const updated = await repo.updatePreset(asDb(tx), p.id, { rule: 'r.new', description: null });
      expect(updated.rule).toBe('r.new');
      expect(updated.description).toBeNull();
      expect(updated.name).toBe('apre-upd'); // untouched
    });
  });

  it('deletePreset removes the row', async () => {
    await withRollback(async (tx) => {
      const p = await repo.createPreset(asDb(tx), { name: 'apre-del', rule: 'r.del', createdBy: 'x' });
      await repo.deletePreset(asDb(tx), p.id);
      expect(await repo.getPreset(asDb(tx), p.id)).toBeNull();
    });
  });
});
