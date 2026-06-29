import { it, expect } from 'vitest';
import type { Prisma } from '@prisma/client';
import { describeIntegration, withRollback } from '@/test/integration';
import * as repo from './form-response.repository';

// form_response FK parent: form_definition (+ optional userId → user). The
// beneficiary link is polymorphic (recordModel/recordId), no FK on recordId.
// Repo Tx = Prisma.TransactionClient → rollback tx passes directly.
const now = () => Date.now();

async function seedForm(tx: Prisma.TransactionClient, slug: string) {
  return tx.form_definition.create({ data: { slug, name: `Form ${slug}`, fields: [], updatedAt: now() } });
}
async function seedUser(tx: Prisma.TransactionClient) {
  return tx.user.create({ data: { firstName: 'Amd', lastName: 'User', updatedAt: now() } });
}

let seq = 0;
const rid = () => `fr-it-${Date.now()}-${seq++}`;

describeIntegration('form-response.repository (integration)', () => {
  it('createResponse → findResponseById; beneficiaryId maps to recordModel/recordId', async () => {
    await withRollback(async (tx) => {
      const form = await seedForm(tx, `frm-rt-${rid()}`);
      const id = rid();

      const created = await repo.createResponse(tx, {
        id,
        formDefinitionId: form.id,
        beneficiaryId: 'benef-123',
        userId: null,
        values: { q1: 'a' },
        status: 'submitted',
        submittedAt: null,
      });
      expect(created).toMatchObject({
        id,
        recordModel: repo.FORM_RESPONSE_RECORD_MODEL,
        recordId: 'benef-123',
        status: 'submitted',
      });

      const found = await repo.findResponseById(tx, id);
      expect(found).toMatchObject({ id, formDefinitionId: form.id, recordId: 'benef-123' });
      expect(found!.values).toEqual({ q1: 'a' });
    });
  });

  it('null beneficiaryId leaves recordModel/recordId null', async () => {
    await withRollback(async (tx) => {
      const form = await seedForm(tx, `frm-nil-${rid()}`);
      const id = rid();
      const created = await repo.createResponse(tx, {
        id,
        formDefinitionId: form.id,
        beneficiaryId: null,
        userId: null,
        values: {},
        status: 'draft',
        submittedAt: null,
      });
      expect(created.recordModel).toBeNull();
      expect(created.recordId).toBeNull();
    });
  });

  it('findResponseById returns null for a missing id', async () => {
    await withRollback(async (tx) => {
      expect(await repo.findResponseById(tx, 'does-not-exist')).toBeNull();
    });
  });

  it('updateResponseValues materialises latest values + optional status', async () => {
    await withRollback(async (tx) => {
      const form = await seedForm(tx, `frm-upd-${rid()}`);
      const id = rid();
      await repo.createResponse(tx, {
        id, formDefinitionId: form.id, beneficiaryId: null, userId: null,
        values: { q1: 1 }, status: 'draft', submittedAt: null,
      });

      await repo.updateResponseValues(tx, id, { q1: 2, q2: 'x' }, 'submitted');
      const found = await repo.findResponseById(tx, id);
      expect(found!.values).toEqual({ q1: 2, q2: 'x' });
      expect(found!.status).toBe('submitted');
    });
  });

  it('latestAmendmentVersion: 0 when none, else highest version', async () => {
    await withRollback(async (tx) => {
      const form = await seedForm(tx, `frm-amd-${rid()}`);
      const user = await seedUser(tx);
      const id = rid();
      await repo.createResponse(tx, {
        id, formDefinitionId: form.id, beneficiaryId: null, userId: user.id,
        values: { a: 1 }, status: 'submitted', submittedAt: new Date(),
      });

      expect(await repo.latestAmendmentVersion(tx, id)).toBe(0);

      await repo.createAmendment(tx, {
        responseId: id, version: 1, previousValues: { a: 1 }, newValues: { a: 2 },
        changedFields: ['a'], amendedBy: user.id, reason: 'fix',
      });
      await repo.createAmendment(tx, {
        responseId: id, version: 2, previousValues: { a: 2 }, newValues: { a: 3 },
        changedFields: ['a'], amendedBy: user.id,
      });
      expect(await repo.latestAmendmentVersion(tx, id)).toBe(2);
    });
  });
});
