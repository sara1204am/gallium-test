import { describe, it, expect } from 'vitest';
import { describeIntegration, withRollback } from '@/test/integration';
import type { Prisma } from '@prisma/client';
import * as repo from './service.repository';

const nowEpoch = () => Date.now();

async function seedProject(tx: Prisma.TransactionClient, id: string) {
  await tx.fe_project.create({
    data: { id, name: 'P', code: 'fe-svc-p', updatedAt: nowEpoch() },
  });
  return id;
}

/** Seed a workbench form (FK target for fe_service_form junctions). */
async function seedForm(
  tx: Prisma.TransactionClient,
  id: string,
  projectId: string,
  title: string,
  uid: string,
) {
  await tx.fe_workbench_form.create({
    data: { id, projectId, title, uid, updatedAt: nowEpoch() },
  });
  return id;
}

describeIntegration('service.repository (integration)', () => {
  it('create → findById/list round-trip + project scoping', async () => {
    await withRollback(async (tx) => {
      const projectId = await seedProject(tx, 'fe-svc-proj-rt');
      const created = await repo.createService(tx, {
        projectId,
        name: 'Health',
        description: 'd',
        color: '#abc',
      });
      expect(created.id).toBeTruthy();
      expect(created).toMatchObject({ name: 'Health', isDefault: false, formIds: [] });

      expect(await repo.findServiceById(tx, projectId, created.id)).toMatchObject({ id: created.id });
      expect(await repo.findServiceById(tx, 'other-proj', created.id)).toBeNull();

      const list = await repo.findServicesByProject(tx, projectId);
      expect(list.map((s) => s.id)).toContain(created.id);
    });
  });

  it('list ordering: isDefault desc then createdAt asc; componentId filter', async () => {
    await withRollback(async (tx) => {
      const projectId = await seedProject(tx, 'fe-svc-proj-ord');
      await tx.fe_component.create({
        data: { id: 'fe-svc-cmp-1', projectId, name: 'Cmp', updatedAt: nowEpoch() },
      });
      const plain = await repo.createService(tx, { projectId, name: 'Plain' });
      const def = await repo.createService(tx, { projectId, name: 'Default', isDefault: true });
      const scoped = await repo.createService(tx, {
        projectId,
        name: 'Scoped',
        componentId: 'fe-svc-cmp-1',
        isDefault: true,
      });

      const all = await repo.findServicesByProject(tx, projectId);
      // default services sort ahead of the non-default one
      expect(all[0]?.isDefault).toBe(true);
      expect(all.map((s) => s.id)).toEqual(expect.arrayContaining([plain.id, def.id, scoped.id]));

      const filtered = await repo.findServicesByProject(tx, projectId, 'fe-svc-cmp-1');
      expect(filtered.map((s) => s.id)).toEqual([scoped.id]);
    });
  });

  it('update applies present-in-object semantics (null clears branding)', async () => {
    await withRollback(async (tx) => {
      const projectId = await seedProject(tx, 'fe-svc-proj-up');
      const s = await repo.createService(tx, { projectId, name: 'X', color: '#111' });
      await repo.updateService(tx, s.id, {
        name: 'Y',
        isDefault: true,
        color: null, // present → clears
        nameI18n: { en: 'Y', fr: 'Z' },
      });
      const got = await repo.findServiceById(tx, projectId, s.id);
      expect(got).toMatchObject({ name: 'Y', isDefault: true, color: null });
      expect(got?.nameI18n).toEqual({ en: 'Y', fr: 'Z' });
    });
  });

  it('junction matrix: replace / add / remove / getServiceFormIds + formCount', async () => {
    await withRollback(async (tx) => {
      const projectId = await seedProject(tx, 'fe-svc-proj-jn');
      const s = await repo.createService(tx, { projectId, name: 'S' });
      const fA = await seedForm(tx, 'fe-svc-wf-a', projectId, 'Alpha', 'bbbb0001');
      const fB = await seedForm(tx, 'fe-svc-wf-b', projectId, 'Bravo', 'bbbb0002');
      const fC = await seedForm(tx, 'fe-svc-wf-c', projectId, 'Charlie', 'bbbb0003');

      await repo.replaceServiceForms(tx, s.id, [fB, fA]);
      // getServiceFormIds returns ids sorted by form title (Alpha < Bravo)
      expect(await repo.getServiceFormIds(tx, s.id)).toEqual([fA, fB]);

      await repo.addServiceForm(tx, s.id, fC);
      await repo.addServiceForm(tx, s.id, fC); // upsert-safe: no duplicate
      expect((await repo.getServiceFormIds(tx, s.id)).sort()).toEqual([fA, fB, fC].sort());

      const withCount = await repo.findServiceByIdWithCount(tx, projectId, s.id);
      expect(withCount?.formCount).toBe(3);
      expect(withCount?.formIds).toEqual([fA, fB, fC]); // sorted by title

      await repo.removeServiceForm(tx, s.id, fB);
      expect((await repo.getServiceFormIds(tx, s.id)).sort()).toEqual([fA, fC].sort());

      // replace with empty clears all
      await repo.replaceServiceForms(tx, s.id, []);
      expect(await repo.getServiceFormIds(tx, s.id)).toEqual([]);
    });
  });

  it('deleteService removes service + its junctions', async () => {
    await withRollback(async (tx) => {
      const projectId = await seedProject(tx, 'fe-svc-proj-del');
      const s = await repo.createService(tx, { projectId, name: 'S' });
      const f = await seedForm(tx, 'fe-svc-wf-d', projectId, 'Delta', 'bbbb0004');
      await repo.addServiceForm(tx, s.id, f);

      await repo.deleteService(tx, projectId, s.id);
      expect(await repo.findServiceById(tx, projectId, s.id)).toBeNull();
      expect(await repo.getServiceFormIds(tx, s.id)).toEqual([]);
    });
  });
});
