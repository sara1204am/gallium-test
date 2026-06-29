import { it, expect } from 'vitest';
import { describeIntegration, withRollback } from '@/test/integration';
import type { Prisma, PrismaClient } from '@prisma/client';
import * as repo from './portal-forms.repository';

// `pf-…` id/slug prefixes avoid unique contention with siblings (form_definition.slug is unique).
type Tx = Prisma.TransactionClient;
const asDb = (tx: Tx) => tx as unknown as PrismaClient;

async function seedBeneficiary(db: PrismaClient, suffix: string) {
  return db.beneficiary.create({
    data: { id: `pf-b-${suffix}`, firstName: 'B', lastName: 'F', email: `pf-${suffix}@portal.io`, softDelete: false, updatedAt: Date.now() },
  });
}

async function seedFormDef(db: PrismaClient, suffix: string) {
  return db.form_definition.create({
    data: { id: `pf-fd-${suffix}`, slug: `pf-slug-${suffix}`, name: `Form ${suffix}`, fields: [], version: 1, softDelete: false, updatedAt: Date.now() },
  });
}

async function seedAssignment(db: PrismaClient, suffix: string, beneficiaryId: string, formDefinitionId: string, extra: Record<string, unknown> = {}) {
  return db.beneficiary_form_assignment.create({
    data: { id: `pf-a-${suffix}`, beneficiaryId, formDefinitionId, status: 'pending', ...extra },
  });
}

describeIntegration('portal-forms.repository (integration)', () => {
  it('listFormAssignments is beneficiary-scoped + status-filterable', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      const b = await seedBeneficiary(db, 'list');
      const other = await seedBeneficiary(db, 'list-other');
      const fd = await seedFormDef(db, 'list');
      const pending = await seedAssignment(db, 'list-p', b.id, fd.id, { status: 'pending' });
      await seedAssignment(db, 'list-s', b.id, fd.id, { status: 'submitted' });
      await seedAssignment(db, 'list-x', other.id, fd.id); // other beneficiary

      const all = await repo.listFormAssignments(db, b.id);
      expect(all.map((a) => a.id).sort()).toEqual(['pf-a-list-p', 'pf-a-list-s']);
      expect(all.every((a) => a.formDefinition.name === 'Form list')).toBe(true);

      const onlyPending = await repo.listFormAssignments(db, b.id, { status: 'pending' });
      expect(onlyPending.map((a) => a.id)).toEqual([pending.id]);
    });
  });

  it('getFormAssignment + getFormDefinitionForBeneficiary gate on ownership', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      const b = await seedBeneficiary(db, 'get');
      const fd = await seedFormDef(db, 'get');
      const a = await seedAssignment(db, 'get', b.id, fd.id);

      expect((await repo.getFormAssignment(db, a.id, b.id))?.id).toBe(a.id);
      expect(await repo.getFormAssignment(db, a.id, 'pf-b-nope')).toBeNull();

      // access guard: only resolves when the beneficiary has an assignment for the form
      expect((await repo.getFormDefinitionForBeneficiary(db, fd.id, b.id))?.id).toBe(fd.id);
      expect(await repo.getFormDefinitionForBeneficiary(db, fd.id, 'pf-b-nope')).toBeNull();
    });
  });

  it('saveFormDraft stores sentinel-prefixed JSON in note, only for pending', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      const b = await seedBeneficiary(db, 'draft');
      const fd = await seedFormDef(db, 'draft');
      const a = await seedAssignment(db, 'draft', b.id, fd.id, { status: 'pending' });

      await repo.saveFormDraft(db, a.id, b.id, { q1: 'answer' });
      const detail = await repo.getFormAssignment(db, a.id, b.id);
      expect(detail?.note).toBe('__draft__{"q1":"answer"}');

      // wrong beneficiary → no write
      await repo.saveFormDraft(db, a.id, 'pf-b-nope', { q1: 'hacked' });
      expect((await repo.getFormAssignment(db, a.id, b.id))?.note).toBe('__draft__{"q1":"answer"}');

      // non-pending assignment → no write (updateMany matches status:'pending' only)
      const sub = await seedAssignment(db, 'draft-sub', b.id, fd.id, { status: 'submitted' });
      await repo.saveFormDraft(db, sub.id, b.id, { q1: 'late' });
      expect((await repo.getFormAssignment(db, sub.id, b.id))?.note).toBeNull();
    });
  });

  it('submitFormAssignment writes a form_response, flips assignment, getFormResponse reads back', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      const b = await seedBeneficiary(db, 'submit');
      const fd = await seedFormDef(db, 'submit');
      const a = await seedAssignment(db, 'submit', b.id, fd.id, { status: 'pending' });

      const responseId = await repo.submitFormAssignment(db, a.id, b.id, fd.id, { q1: 'final' });
      expect(responseId).toBeTruthy();

      const after = await repo.getFormAssignment(db, a.id, b.id);
      expect(after?.status).toBe('submitted');
      expect(after?.completedAt).not.toBeNull();

      const resp = await repo.getFormResponse(db, a.id);
      expect(resp?.id).toBe(responseId);
      expect(resp?.values).toEqual({ q1: 'final' });
    });
  });

  it('getFormResponse returns the newest response for an assignment', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      const b = await seedBeneficiary(db, 'newest');
      const fd = await seedFormDef(db, 'newest');
      const a = await seedAssignment(db, 'newest', b.id, fd.id);

      await db.form_response.create({
        data: { formDefinitionId: fd.id, values: { v: 1 }, recordModel: 'beneficiary_form_assignment', recordId: a.id, status: 'submitted', submittedAt: new Date('2024-01-01') },
      });
      const newer = await db.form_response.create({
        data: { formDefinitionId: fd.id, values: { v: 2 }, recordModel: 'beneficiary_form_assignment', recordId: a.id, status: 'submitted', submittedAt: new Date('2025-01-01') },
      });
      expect((await repo.getFormResponse(db, a.id))?.id).toBe(newer.id);
    });
  });
});
