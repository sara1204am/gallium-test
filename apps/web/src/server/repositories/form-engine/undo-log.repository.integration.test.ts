import { describe, it, expect } from 'vitest';
import { describeIntegration, withRollback } from '@/test/integration';
import type { Prisma, PrismaClient } from '@prisma/client';
import * as repo from './undo-log.repository';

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

describeIntegration('undo-log.repository (integration)', () => {
  it('append → list, getUndoStatus reflects pending entry', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      const formId = await seedForm(tx, 'fe-ul-app');
      const entry = await repo.appendUndoEntry(db, {
        formId,
        userId: 'u1',
        userName: 'User One',
        opType: 'edit-field',
        fieldUid: 'aaaaaaaa',
        beforeState: { label: 'Old' },
        afterState: { label: 'New' },
        description: 'Edited label',
      });
      expect(entry).toMatchObject({
        formId,
        userId: 'u1',
        opType: 'edit-field',
        fieldUid: 'aaaaaaaa',
        isUndone: false,
      });

      const list = await repo.listUndoLog(db, formId);
      expect(list.map((e) => e.id)).toEqual([entry.id]);

      const status = await repo.getUndoStatus(db, formId, 'u1');
      expect(status).toMatchObject({
        canUndo: true,
        canRedo: false,
        nextUndoDescription: 'Edited label',
      });
    });
  });

  it('undo applies beforeState onto matched leaf; redo reapplies afterState', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      const formId = await seedForm(tx, 'fe-ul-field', [
        { uid: 'aaaaaaaa', key: 'name', type: 'text', label: 'Current' },
      ]);
      await repo.appendUndoEntry(db, {
        formId,
        userId: 'u1',
        opType: 'edit-field',
        fieldUid: 'aaaaaaaa',
        beforeState: { label: 'Before' },
        afterState: { label: 'After' },
        description: 'edit',
      });

      const undone = await repo.applyUndo(db, formId, 'u1');
      expect(undone).toMatchObject({ isUndone: true });
      let form = await tx.fe_workbench_form.findUnique({ where: { id: formId } });
      let schema = form!.schema as Array<Record<string, unknown>>;
      expect(schema[0]!.label).toBe('Before'); // beforeState applied

      let status = await repo.getUndoStatus(db, formId, 'u1');
      expect(status).toMatchObject({ canUndo: false, canRedo: true });

      const redone = await repo.applyRedo(db, formId, 'u1');
      expect(redone).toMatchObject({ isUndone: false });
      form = await tx.fe_workbench_form.findUnique({ where: { id: formId } });
      schema = form!.schema as Array<Record<string, unknown>>;
      expect(schema[0]!.label).toBe('After'); // afterState reapplied

      // nothing left to redo
      expect(await repo.applyRedo(db, formId, 'u1')).toBeNull();
    });
  });

  it('undo with no fieldUid restores whole-form schema/columns snapshot', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      const formId = await seedForm(tx, 'fe-ul-form', [{ uid: 'aaaaaaaa', key: 'a', type: 'text' }]);
      await repo.appendUndoEntry(db, {
        formId,
        userId: 'u1',
        opType: 'autosave',
        fieldUid: null,
        beforeState: { schema: [{ uid: 'bbbbbbbb', key: 'restored', type: 'text' }], columns: [] },
        description: 'checkpoint',
      });

      await repo.applyUndo(db, formId, 'u1');
      const form = await tx.fe_workbench_form.findUnique({ where: { id: formId } });
      const schema = form!.schema as Array<Record<string, unknown>>;
      expect(schema[0]!.key).toBe('restored');
    });
  });

  it('applyUndo/applyRedo return null when nothing to do', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      const formId = await seedForm(tx, 'fe-ul-empty');
      expect(await repo.applyUndo(db, formId, 'u1')).toBeNull();
      expect(await repo.applyRedo(db, formId, 'u1')).toBeNull();
      const status = await repo.getUndoStatus(db, formId, 'u1');
      expect(status).toMatchObject({ canUndo: false, canRedo: false });
    });
  });

  it('clearUndoLog removes all entries for a form', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      const formId = await seedForm(tx, 'fe-ul-clear');
      await repo.appendUndoEntry(db, { formId, userId: 'u1', opType: 'x', description: 'a' });
      await repo.appendUndoEntry(db, { formId, userId: 'u1', opType: 'y', description: 'b' });
      expect((await repo.listUndoLog(db, formId)).length).toBe(2);
      await repo.clearUndoLog(db, formId);
      expect(await repo.listUndoLog(db, formId)).toEqual([]);
    });
  });
});
