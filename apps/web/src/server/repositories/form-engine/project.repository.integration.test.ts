import { describe, it, expect } from 'vitest';
import { describeIntegration, withRollback } from '@/test/integration';
import type { Prisma, PrismaClient } from '@prisma/client';
import * as repo from './project.repository';

const asDb = (tx: Prisma.TransactionClient) => tx as unknown as PrismaClient;

describeIntegration('project.repository (integration)', () => {
  it('create → findById / findProject / resolveSingletonProjectId round-trip', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      const created = await repo.createProject(db, {
        id: 'fe-proj-rt',
        name: 'RT',
        code: 'fe-proj-rt',
        description: 'desc',
        languages: ['en', 'fr'],
        defaultLanguage: 'fr',
      });
      expect(created).toMatchObject({
        id: 'fe-proj-rt',
        name: 'RT',
        code: 'fe-proj-rt',
        description: 'desc',
        languages: ['en', 'fr'],
        defaultLanguage: 'fr',
        activeComponentId: null,
      });

      expect(await repo.findProjectById(db, 'fe-proj-rt')).toMatchObject({ id: 'fe-proj-rt' });
      expect(await repo.findProjectById(db, 'nope')).toBeNull();

      // findProject / resolveSingletonProjectId pick the oldest by createdAt.
      expect(await repo.findProject(db)).not.toBeNull();
      expect(await repo.resolveSingletonProjectId(db)).toBeTruthy();
    });
  });

  it('create applies defaults when optional fields omitted', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      const p = await repo.createProject(db, { id: 'fe-proj-def', name: 'D' });
      expect(p).toMatchObject({
        code: '',
        description: '',
        languages: ['en'],
        defaultLanguage: 'en',
      });
    });
  });

  it('update writes only present keys', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      await repo.createProject(db, { id: 'fe-proj-up', name: 'Old', code: 'c' });
      const updated = await repo.updateProject(db, 'fe-proj-up', {
        name: 'New',
        languages: ['en', 'es'],
      });
      expect(updated).toMatchObject({
        name: 'New',
        code: 'c', // untouched
        languages: ['en', 'es'],
      });
    });
  });

  it('setActiveComponent sets and clears activeComponentId', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      await repo.createProject(db, { id: 'fe-proj-ac', name: 'AC' });
      await tx.fe_component.create({
        data: { id: 'fe-proj-ac-cmp', projectId: 'fe-proj-ac', name: 'C', updatedAt: Date.now() },
      });
      const set = await repo.setActiveComponent(db, 'fe-proj-ac', 'fe-proj-ac-cmp');
      expect(set.activeComponentId).toBe('fe-proj-ac-cmp');
      const cleared = await repo.setActiveComponent(db, 'fe-proj-ac', null);
      expect(cleared.activeComponentId).toBeNull();
    });
  });
});
