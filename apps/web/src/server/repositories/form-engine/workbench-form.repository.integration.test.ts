import { describe, it, expect } from 'vitest';
import { describeIntegration, withRollback } from '@/test/integration';
import type { Prisma } from '@prisma/client';
import * as repo from './workbench-form.repository';

const nowEpoch = () => Date.now();

async function seedProject(tx: Prisma.TransactionClient, id: string) {
  await tx.fe_project.create({
    data: { id, name: 'P', code: 'fe-wb-p', defaultLanguage: 'en', updatedAt: nowEpoch() },
  });
  return id;
}

async function seedComponent(
  tx: Prisma.TransactionClient,
  id: string,
  projectId: string,
  commonFields: unknown[] = [],
) {
  await tx.fe_component.create({
    data: {
      id,
      projectId,
      name: 'Cmp',
      commonFields: commonFields as Prisma.InputJsonValue,
      updatedAt: nowEpoch(),
    },
  });
  return id;
}

describeIntegration('workbench-form.repository (integration)', () => {
  it('create stamps uid/fieldCount → findById/byUid/resolve round-trip', async () => {
    await withRollback(async (tx) => {
      const projectId = await seedProject(tx, 'fe-wb-proj-rt');
      const { id, uid } = await repo.createWorkbenchForm(tx, {
        projectId,
        formId: 'intake',
        title: 'Intake',
        schema: [{ type: 'title', label: 'Sec' }, { type: 'text', key: 'name' }],
      });
      expect(id).toBeTruthy();
      expect(uid).toMatch(/^[0-9a-f]{8}$/);

      const byId = await repo.findWorkbenchFormById(tx, projectId, id);
      expect(byId).toMatchObject({ id, formId: 'intake', title: 'Intake', fieldCount: 1 });
      expect(byId?.serviceIds).toEqual([]); // decorated junction list
      expect(byId?.health).toBeNull();
      // leaf field got a stamped uid
      const leaf = byId!.schema.find((f) => (f as unknown as Record<string, unknown>).key === 'name');
      expect((leaf as unknown as Record<string, unknown>).uid).toMatch(/^[0-9a-f]{8}$/);

      expect(await repo.findWorkbenchFormByUid(tx, uid)).toMatchObject({ id });
      expect(await repo.resolveWorkbenchFormId(tx, projectId, id)).toBe(id);
      expect(await repo.resolveWorkbenchFormId(tx, projectId, uid)).toBe(id);
      expect(await repo.resolveWorkbenchFormId(tx, projectId, 'nope')).toBeNull();
      // wrong-project scope
      expect(await repo.findWorkbenchFormById(tx, 'other', id)).toBeNull();
    });
  });

  it('list by project filters component/service + excludes soft-deleted', async () => {
    await withRollback(async (tx) => {
      const projectId = await seedProject(tx, 'fe-wb-proj-list');
      const cmp = await seedComponent(tx, 'fe-wb-cmp-l', projectId);
      const a = await repo.createWorkbenchForm(tx, { projectId, componentId: cmp, formId: 'a', title: 'A' });
      const b = await repo.createWorkbenchForm(tx, { projectId, formId: 'b', title: 'B' });
      await repo.deleteWorkbenchForm(tx, projectId, b.id);

      const all = await repo.findWorkbenchFormsByProject(tx, projectId);
      const ids = all.map((f) => f.id);
      expect(ids).toContain(a.id);
      expect(ids).not.toContain(b.id); // soft-deleted excluded

      const byCmp = await repo.findWorkbenchFormsByProject(tx, projectId, { componentId: cmp });
      expect(byCmp.map((f) => f.id)).toEqual([a.id]);

      // service filter via junction
      await tx.fe_service.create({
        data: { id: 'fe-wb-svc-l', projectId, name: 'S', updatedAt: nowEpoch() },
      });
      await tx.fe_service_form.create({ data: { serviceId: 'fe-wb-svc-l', formId: a.id } });
      const bySvc = await repo.findWorkbenchFormsByProject(tx, projectId, { serviceId: 'fe-wb-svc-l' });
      expect(bySvc.map((f) => f.id)).toEqual([a.id]);
    });
  });

  it('slug existence guard honours project scope + excludeId', async () => {
    await withRollback(async (tx) => {
      const projectId = await seedProject(tx, 'fe-wb-proj-slug');
      const { id } = await repo.createWorkbenchForm(tx, { projectId, formId: 'dup' });
      expect(await repo.workbenchFormSlugExists(tx, projectId, 'dup')).toBe(true);
      expect(await repo.workbenchFormSlugExists(tx, projectId, 'dup', id)).toBe(false); // excluded
      expect(await repo.workbenchFormSlugExists(tx, projectId, 'other')).toBe(false);
    });
  });

  it('update writes only present keys + restamps fieldCount', async () => {
    await withRollback(async (tx) => {
      const projectId = await seedProject(tx, 'fe-wb-proj-up');
      const { id } = await repo.createWorkbenchForm(tx, { projectId, formId: 'f', title: 'Old' });
      await repo.updateWorkbenchForm(tx, projectId, id, {
        title: 'New',
        status: 'analyzed',
        schema: [{ type: 'text', key: 'a' }, { type: 'number', key: 'b' }],
      });
      const got = await repo.findWorkbenchFormById(tx, projectId, id);
      expect(got).toMatchObject({ title: 'New', status: 'analyzed', fieldCount: 2 });

      await expect(repo.updateWorkbenchForm(tx, projectId, 'missing', { title: 'x' })).rejects.toThrow();
    });
  });

  it('softDelete hides form; common-fields form cannot be deleted', async () => {
    await withRollback(async (tx) => {
      const projectId = await seedProject(tx, 'fe-wb-proj-del');
      const { id } = await repo.createWorkbenchForm(tx, { projectId, formId: 'x' });
      await repo.deleteWorkbenchForm(tx, projectId, id);
      expect(await repo.findWorkbenchFormById(tx, projectId, id)).toBeNull();

      const gi = await repo.createWorkbenchForm(tx, { projectId, formId: 'gi', role: 'common-fields' });
      await expect(repo.deleteWorkbenchForm(tx, projectId, gi.id)).rejects.toThrow(/General Information/);
    });
  });

  it('bulkDelete soft-deletes all non-common-fields forms', async () => {
    await withRollback(async (tx) => {
      const projectId = await seedProject(tx, 'fe-wb-proj-bulk');
      const a = await repo.createWorkbenchForm(tx, { projectId, formId: 'a' });
      const b = await repo.createWorkbenchForm(tx, { projectId, formId: 'b' });
      const gi = await repo.createWorkbenchForm(tx, { projectId, formId: 'gi', role: 'common-fields' });

      const n = await repo.bulkDeleteWorkbenchForms(tx, projectId);
      expect(n).toBe(2);
      const remaining = await repo.findWorkbenchFormsByProject(tx, projectId);
      expect(remaining.map((f) => f.id)).toEqual([gi.id]); // GI form survives
      expect(remaining.map((f) => f.id)).not.toContain(a.id);
      expect(remaining.map((f) => f.id)).not.toContain(b.id);

      expect(await repo.bulkDeleteWorkbenchForms(tx, projectId)).toBe(0); // nothing left to delete
    });
  });

  it('approveWorkbenchForm stamps reviewer fields + approved status', async () => {
    await withRollback(async (tx) => {
      const projectId = await seedProject(tx, 'fe-wb-proj-app');
      const { id } = await repo.createWorkbenchForm(tx, { projectId, formId: 'f' });
      await repo.approveWorkbenchForm(tx, id, 'Reviewer Name');
      const got = await repo.findWorkbenchFormById(tx, projectId, id);
      expect(got).toMatchObject({
        status: 'approved',
        reviewerApproved: true,
        reviewerApprovedBy: 'Reviewer Name',
      });
      expect(got?.reviewerApprovedAt).toBeTruthy();
    });
  });

  it('syncGeneralInfoForm creates then refreshes the common-fields form (idempotent)', async () => {
    await withRollback(async (tx) => {
      const projectId = await seedProject(tx, 'fe-wb-proj-gi');
      const cmp = await seedComponent(tx, 'fe-wb-cmp-gi', projectId, [
        { key: 'full_name', type: 'text' },
      ]);

      const first = await repo.syncGeneralInfoForm(tx, projectId, cmp);
      expect(first.created).toBe(true);
      expect(first.uid).toMatch(/^[0-9a-f]{8}$/);

      const gi = await tx.fe_workbench_form.findFirst({
        where: { projectId, componentId: cmp, role: 'common-fields' },
      });
      expect(gi).toMatchObject({ role: 'common-fields', fieldCount: 1 });

      // second call refreshes the same row, created=false
      const second = await repo.syncGeneralInfoForm(tx, projectId, cmp);
      expect(second.created).toBe(false);
      expect(second.uid).toBe(first.uid);

      await expect(repo.syncGeneralInfoForm(tx, projectId, 'missing-cmp')).rejects.toThrow();
    });
  });
});
