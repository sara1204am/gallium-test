import { describe, it, expect } from 'vitest';
import { describeIntegration, withRollback } from '@/test/integration';
import type { Prisma } from '@prisma/client';
import * as repo from './component.repository';

const nowEpoch = () => Date.now();

/** Seed a minimal fe_project parent (FK for fe_component). */
async function seedProject(tx: Prisma.TransactionClient, id: string) {
  await tx.fe_project.create({
    data: { id, name: 'P', code: 'fe-cmp-p', updatedAt: nowEpoch() },
  });
  return id;
}

describeIntegration('component.repository (integration)', () => {
  it('create → findById/list round-trip', async () => {
    await withRollback(async (tx) => {
      const projectId = await seedProject(tx, 'fe-cmp-proj-rt');
      const created = await repo.createComponent(tx, {
        projectId,
        name: 'Intake',
        description: 'd',
        icon: 'i',
        color: '#fff',
      });
      expect(created.id).toBeTruthy();
      expect(created).toMatchObject({ name: 'Intake', active: true, commonFields: [] });

      expect(await repo.findComponentById(tx, projectId, created.id)).toMatchObject({
        id: created.id,
        name: 'Intake',
      });
      // project scoping: wrong project → null
      expect(await repo.findComponentById(tx, 'other-proj', created.id)).toBeNull();

      const list = await repo.findComponentsByProject(tx, projectId);
      expect(list.map((c) => c.id)).toContain(created.id);
    });
  });

  it('update mutates fields incl. commonFields', async () => {
    await withRollback(async (tx) => {
      const projectId = await seedProject(tx, 'fe-cmp-proj-up');
      const c = await repo.createComponent(tx, { projectId, name: 'A' });
      const updated = await repo.updateComponent(tx, c.id, {
        name: 'B',
        active: false,
        commonFields: [{ key: 'full_name', type: 'text' }],
      });
      expect(updated).toMatchObject({ name: 'B', active: false });
      expect(updated.commonFields).toEqual([{ key: 'full_name', type: 'text' }]);
    });
  });

  it('counts decoration: serviceCount + formCount + analyzedFormCount', async () => {
    await withRollback(async (tx) => {
      const projectId = await seedProject(tx, 'fe-cmp-proj-cnt');
      const c = await repo.createComponent(tx, { projectId, name: 'C' });

      await tx.fe_service.create({
        data: { id: 'fe-cmp-svc-1', projectId, componentId: c.id, name: 'S', updatedAt: nowEpoch() },
      });
      await tx.fe_workbench_form.create({
        data: { id: 'fe-cmp-wf-1', projectId, componentId: c.id, status: 'analyzed', uid: 'aaaa0001', updatedAt: nowEpoch() },
      });
      await tx.fe_workbench_form.create({
        data: { id: 'fe-cmp-wf-2', projectId, componentId: c.id, status: 'uploaded', uid: 'aaaa0002', updatedAt: nowEpoch() },
      });
      // soft-deleted form is excluded from counts
      await tx.fe_workbench_form.create({
        data: { id: 'fe-cmp-wf-3', projectId, componentId: c.id, status: 'analyzed', softDelete: true, uid: 'aaaa0003', updatedAt: nowEpoch() },
      });

      const withCounts = await repo.findComponentByIdWithCounts(tx, projectId, c.id);
      expect(withCounts).toMatchObject({
        serviceCount: 1,
        catalogCount: 0,
        formCount: 2,
        analyzedFormCount: 1,
      });

      const list = await repo.findComponentsByProjectWithCounts(tx, projectId);
      expect(list.find((x) => x.id === c.id)).toMatchObject({ formCount: 2 });
    });
  });

  it('deleteComponent removes it; findActiveComponent resolves/handles null', async () => {
    await withRollback(async (tx) => {
      const projectId = await seedProject(tx, 'fe-cmp-proj-del');
      const c = await repo.createComponent(tx, { projectId, name: 'D' });

      expect(await repo.findActiveComponent(tx, projectId, null)).toBeNull();
      expect(await repo.findActiveComponent(tx, projectId, c.id)).toMatchObject({ id: c.id });

      await repo.deleteComponent(tx, projectId, c.id);
      expect(await repo.findComponentById(tx, projectId, c.id)).toBeNull();
      expect(await repo.findActiveComponent(tx, projectId, c.id)).toBeNull();
    });
  });
});
