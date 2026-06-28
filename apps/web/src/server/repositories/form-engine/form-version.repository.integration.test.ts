import { describe, it, expect } from 'vitest';
import { describeIntegration, withRollback } from '@/test/integration';
import type { Prisma, PrismaClient } from '@prisma/client';
import * as repo from './form-version.repository';

const asDb = (tx: Prisma.TransactionClient) => tx as unknown as PrismaClient;
const nowEpoch = () => Date.now();

async function seedForm(tx: Prisma.TransactionClient, id: string, schema: unknown[] = []) {
  const projectId = `${id}-proj`;
  await tx.fe_project.create({
    data: { id: projectId, name: 'P', code: projectId, defaultLanguage: 'en', updatedAt: nowEpoch() },
  });
  await tx.fe_workbench_form.create({
    data: {
      id,
      projectId,
      formId: 'f',
      schema: schema as Prisma.InputJsonValue,
      updatedAt: nowEpoch(),
    },
  });
  return id;
}

describeIntegration('form-version.repository (integration)', () => {
  it('diffFields summarises added/removed/renamed/modified by uid', () => {
    const oldF = [
      { uid: 'aaaaaaaa', key: 'name', type: 'text', label: 'Name' },
      { uid: 'bbbbbbbb', key: 'age', type: 'number' },
      { type: 'title', label: 'Section' }, // titles ignored
    ];
    const newF = [
      { uid: 'aaaaaaaa', key: 'full_name', type: 'text', label: 'Full Name' }, // renamed + label changed
      { uid: 'cccccccc', key: 'email', type: 'text' }, // added
      // bbbbbbbb removed
    ];
    const d = repo.diffFields(oldF, newF);
    expect(d.added).toEqual(['email']);
    expect(d.removed).toEqual(['age']);
    expect(d.renamed).toEqual([{ from: 'name', to: 'full_name' }]);
    expect(d.modified).toEqual(['full_name']); // label (watched prop) changed
  });

  it('snapshot increments version + bumps parent currentVersion; second snapshot carries changeSummary', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      const formId = await seedForm(tx, 'fe-fv-snap', [
        { uid: 'aaaaaaaa', key: 'a', type: 'text' },
      ]);

      const v1 = await repo.snapshotForm(db, formId, { notes: 'first', label: 'L1', createdBy: 'u1' });
      expect(v1.version).toBe(1);

      let parent = await tx.fe_workbench_form.findUnique({ where: { id: formId } });
      expect(parent!.currentVersion).toBe(1);

      // mutate the form then snapshot again — diff vs v1 is computed
      await tx.fe_workbench_form.update({
        where: { id: formId },
        data: {
          schema: [
            { uid: 'aaaaaaaa', key: 'a', type: 'text' },
            { uid: 'bbbbbbbb', key: 'b', type: 'number' },
          ] as Prisma.InputJsonValue,
        },
      });
      const v2 = await repo.snapshotForm(db, formId);
      expect(v2.version).toBe(2);

      const fetched = await repo.findVersion(db, formId, 2);
      expect(fetched).toMatchObject({ version: 2, formId });
      expect(fetched!.changeSummary).toMatchObject({ added: ['b'] });

      parent = await tx.fe_workbench_form.findUnique({ where: { id: formId } });
      expect(parent!.currentVersion).toBe(2);

      // first snapshot has no changeSummary (no prior version)
      const v1Fetched = await repo.findVersion(db, formId, 1);
      expect(v1Fetched!.changeSummary).toBeNull();
      expect(v1Fetched!.label).toBe('L1');
      expect(v1Fetched!.createdBy).toBe('u1');

      await expect(repo.snapshotForm(db, 'missing')).rejects.toThrow(/not found/);
    });
  });

  it('listVersions returns metadata newest-first; findVersion(missing) → null', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      const formId = await seedForm(tx, 'fe-fv-list', [{ uid: 'aaaaaaaa', key: 'a', type: 'text' }]);
      await repo.snapshotForm(db, formId, { notes: 'n1' });
      await repo.snapshotForm(db, formId, { notes: 'n2' });

      const list = await repo.listVersions(db, formId);
      expect(list.map((v) => v.version)).toEqual([2, 1]); // desc
      expect(list[0]).toMatchObject({ notes: 'n2', fieldCount: 1 });

      expect(await repo.findVersion(db, formId, 99)).toBeNull();
    });
  });

  it('restore overwrites current schema + appends a new version', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      const formId = await seedForm(tx, 'fe-fv-rest', [{ uid: 'aaaaaaaa', key: 'orig', type: 'text' }]);
      await repo.snapshotForm(db, formId); // v1 = orig

      await tx.fe_workbench_form.update({
        where: { id: formId },
        data: { schema: [{ uid: 'bbbbbbbb', key: 'changed', type: 'text' }] as Prisma.InputJsonValue },
      });
      await repo.snapshotForm(db, formId); // v2 = changed

      const res = await repo.restoreVersion(db, formId, 1, 'restorer');
      expect(res).toEqual({ version: 3, restoredFrom: 1 });

      const parent = await tx.fe_workbench_form.findUnique({ where: { id: formId } });
      expect(parent!.currentVersion).toBe(3);
      const schema = parent!.schema as Array<Record<string, unknown>>;
      expect(schema[0]!.key).toBe('orig'); // restored

      const v3 = await repo.findVersion(db, formId, 3);
      expect(v3!.notes).toBe('Restored from v1');
      expect(v3!.createdBy).toBe('restorer');

      await expect(repo.restoreVersion(db, formId, 99)).rejects.toThrow(/not found/);
    });
  });
});
