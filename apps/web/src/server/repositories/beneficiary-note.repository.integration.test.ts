import { it, expect } from 'vitest';
import type { Prisma } from '@prisma/client';
import { describeIntegration, withRollback } from '@/test/integration';
import * as repo from './beneficiary-note.repository';

// beneficiary_note FK parent: beneficiary (+ optional createdBy → user). Repo's
// Db = PrismaClient | TransactionClient, so the rollback tx passes directly.
const now = () => Date.now();

async function seedBeneficiary(tx: Prisma.TransactionClient) {
  return tx.beneficiary.create({ data: { firstName: 'Note', lastName: 'Benef', updatedAt: now() } });
}
async function seedUser(tx: Prisma.TransactionClient) {
  return tx.user.create({ data: { firstName: 'Au', lastName: 'Thor', updatedAt: now() } });
}

const noteData = (beneficiaryId: string, createdBy: string | null, zIndex = 1) => ({
  beneficiaryId,
  body: 'hello',
  color: 'yellow',
  x: 10,
  y: 20,
  w: 230,
  h: 165,
  zIndex,
  createdBy,
});

describeIntegration('beneficiary-note.repository (integration)', () => {
  it('createNote → findNoteById round-trip with author join', async () => {
    await withRollback(async (tx) => {
      const benef = await seedBeneficiary(tx);
      const author = await seedUser(tx);

      const created = await repo.createNote(tx, noteData(benef.id, author.id));
      expect(created.id).toBeTruthy();
      expect(created.author).toMatchObject({ id: author.id, firstName: 'Au' });

      const found = await repo.findNoteById(tx, created.id);
      expect(found).toMatchObject({ id: created.id, body: 'hello', x: 10 });
    });
  });

  it('null author resolves to null', async () => {
    await withRollback(async (tx) => {
      const benef = await seedBeneficiary(tx);
      const created = await repo.createNote(tx, noteData(benef.id, null));
      expect(created.author).toBeNull();
    });
  });

  it('listNotes returns non-deleted notes ordered by zIndex asc', async () => {
    await withRollback(async (tx) => {
      const benef = await seedBeneficiary(tx);
      const high = await repo.createNote(tx, noteData(benef.id, null, 5));
      const low = await repo.createNote(tx, noteData(benef.id, null, 1));
      const gone = await repo.createNote(tx, noteData(benef.id, null, 3));
      await repo.softDeleteNote(tx, gone.id);

      const list = await repo.listNotes(tx, benef.id);
      expect(list.map((n) => n.id)).toEqual([low.id, high.id]);
    });
  });

  it('maxZIndex returns the highest live zIndex, 0 when none', async () => {
    await withRollback(async (tx) => {
      const benef = await seedBeneficiary(tx);
      expect(await repo.maxZIndex(tx, benef.id)).toBe(0);
      await repo.createNote(tx, noteData(benef.id, null, 7));
      await repo.createNote(tx, noteData(benef.id, null, 3));
      expect(await repo.maxZIndex(tx, benef.id)).toBe(7);
    });
  });

  it('updateNote mutates; softDeleteNote hides from find/list', async () => {
    await withRollback(async (tx) => {
      const benef = await seedBeneficiary(tx);
      const note = await repo.createNote(tx, noteData(benef.id, null));

      const updated = await repo.updateNote(tx, note.id, { body: 'edited', color: 'blue', x: 99 });
      expect(updated).toMatchObject({ body: 'edited', color: 'blue', x: 99 });

      await repo.softDeleteNote(tx, note.id);
      expect(await repo.findNoteById(tx, note.id)).toBeNull();
      expect(await repo.listNotes(tx, benef.id)).toEqual([]);
    });
  });
});
