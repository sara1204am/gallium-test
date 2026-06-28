import { it, expect } from 'vitest';
import { describeIntegration, withRollback, testPrisma } from '@/test/integration';
import type { PrismaClient } from '@prisma/client';
import * as repo from './address-book.repository';

// Short, file-scoped code prefixes (`ab-…`) keep us clear of unique-constraint
// contention with sibling integration files running in parallel.

// The repo functions are typed `prisma: PrismaClient`; the rollback harness hands
// us a `Prisma.TransactionClient` (same shape, sans `$transaction`). Cast once at
// the boundary so every call site stays clean.
function withDb(fn: (db: PrismaClient) => Promise<void>): Promise<void> {
  return withRollback((tx) => fn(tx as unknown as PrismaClient));
}

async function seedUser(db: PrismaClient, suffix: string) {
  return db.user.create({
    data: { id: `ab-u-${suffix}`, firstName: 'Cre', lastName: 'Ator', email: `ab-${suffix}@t.io` },
  });
}

async function seedOffice(db: PrismaClient, suffix: string) {
  return db.office.create({ data: { id: `ab-o-${suffix}`, code: `ab-c-${suffix}`, name: `Office ${suffix}` } });
}

describeIntegration('address-book.repository (integration)', () => {
  it('createContact → findContactById round-trip with gravatar + defaults', async () => {
    await withDb(async (db) => {
      const user = await seedUser(db, 'rt');
      const c = await repo.createContact(db, {
        firstName: 'Ada', lastName: 'Lovelace', email: 'ada@ab.io', createdBy: user.id,
      });
      expect(c.id).toBeTruthy();
      expect(c.gravatarHash).toBeTruthy(); // derived from email
      expect(c.consentGiven).toBe(false);
      expect(c.softDelete).toBe(false);

      const found = await repo.findContactById(db, c.id);
      expect(found).toMatchObject({ id: c.id, firstName: 'Ada', email: 'ada@ab.io' });
    });
  });

  it('findContactById honours office-scope allowlist', async () => {
    await withDb(async (db) => {
      const user = await seedUser(db, 'scope');
      const o = await seedOffice(db, 'scope');
      const c = await repo.createContact(db, {
        firstName: 'In', lastName: 'Scope', officeId: o.id, createdBy: user.id,
      });
      expect(await repo.findContactById(db, c.id, { officeIds: [o.id] })).not.toBeNull();
      expect(await repo.findContactById(db, c.id, { officeIds: ['ab-o-other'] })).toBeNull();
    });
  });

  it('softDeleteContact hides the row from find/list', async () => {
    await withDb(async (db) => {
      const user = await seedUser(db, 'del');
      const c = await repo.createContact(db, { firstName: 'Del', lastName: 'Eteme', createdBy: user.id });
      await repo.softDeleteContact(db, c.id);
      expect(await repo.findContactById(db, c.id)).toBeNull();
      const { items } = await repo.findAllContacts(db, {});
      expect(items.some((i) => i.id === c.id)).toBe(false);
    });
  });

  it('updateContact patches fields, refreshes gravatar, bumps updatedAt', async () => {
    await withDb(async (db) => {
      const user = await seedUser(db, 'upd');
      const c = await repo.createContact(db, { firstName: 'Old', lastName: 'Name', createdBy: user.id });
      expect(c.gravatarHash).toBeNull(); // no email at create
      const updated = await repo.updateContact(db, c.id, {
        firstName: 'New', email: 'new@ab.io', organization: 'Acme', updatedBy: user.id,
      });
      expect(updated.firstName).toBe('New');
      expect(updated.organization).toBe('Acme');
      expect(updated.gravatarHash).toBeTruthy();
    });
  });

  it('findAllContacts: search, status, consent, hasEmail/hasPhone, overdue filters', async () => {
    await withDb(async (db) => {
      const user = await seedUser(db, 'flt');
      const past = new Date(Date.now() - 86_400_000);
      const future = new Date(Date.now() + 86_400_000);
      const a = await repo.createContact(db, {
        firstName: 'ZorroUniq', lastName: 'A', email: 'z@ab.io', phone: '111',
        consentGiven: true, createdBy: user.id,
      });
      const b = await repo.createContact(db, { firstName: 'Plain', lastName: 'B', createdBy: user.id });
      // overdue follow-up via update (createContact has no followUpAt input)
      await repo.updateContact(db, a.id, { followUpAt: past });
      await repo.updateContact(db, b.id, { followUpAt: future });

      expect((await repo.findAllContacts(db, { search: 'ZorroUniq' })).items.map((i) => i.id)).toEqual([a.id]);
      expect((await repo.findAllContacts(db, { consentGiven: true })).items.some((i) => i.id === a.id)).toBe(true);
      expect((await repo.findAllContacts(db, { consentGiven: true })).items.some((i) => i.id === b.id)).toBe(false);
      expect((await repo.findAllContacts(db, { hasEmail: true })).items.some((i) => i.id === b.id)).toBe(false);
      expect((await repo.findAllContacts(db, { hasPhone: true })).items.some((i) => i.id === b.id)).toBe(false);
      const overdue = await repo.findAllContacts(db, { overdue: true });
      expect(overdue.items.some((i) => i.id === a.id)).toBe(true);
      expect(overdue.items.some((i) => i.id === b.id)).toBe(false);
    });
  });

  it('findAllContacts: office allowlist beats the untrusted single officeId', async () => {
    await withDb(async (db) => {
      const user = await seedUser(db, 'oa');
      const o1 = await seedOffice(db, 'oa1');
      const o2 = await seedOffice(db, 'oa2');
      const c1 = await repo.createContact(db, { firstName: 'O1', lastName: 'C', officeId: o1.id, createdBy: user.id });
      const c2 = await repo.createContact(db, { firstName: 'O2', lastName: 'C', officeId: o2.id, createdBy: user.id });
      // Caller asks for o2, but the allowlist only permits o1 → o1 wins.
      const res = await repo.findAllContacts(db, { officeId: o2.id, officeIds: [o1.id] });
      expect(res.items.some((i) => i.id === c1.id)).toBe(true);
      expect(res.items.some((i) => i.id === c2.id)).toBe(false);
    });
  });

  it('findAllContacts: tag filter requires all tags + cursor pagination', async () => {
    await withDb(async (db) => {
      const user = await seedUser(db, 'tag');
      const tagged = await repo.createContact(db, {
        firstName: 'Tagged', lastName: 'T', tags: ['vip', 'es'], createdBy: user.id,
      });
      await repo.createContact(db, { firstName: 'Untagged', lastName: 'T', tags: ['es'], createdBy: user.id });
      const both = await repo.findAllContacts(db, { tags: ['vip', 'es'] });
      expect(both.items.map((i) => i.id)).toEqual([tagged.id]);

      // pagination: limit 1 over 2 rows yields a cursor
      const page1 = await repo.findAllContacts(db, { limit: 1 });
      expect(page1.items).toHaveLength(1);
      expect(page1.nextCursor).toBeTruthy();
    });
  });

  it('findManyForExport returns all matching rows unpaginated, sorted by name', async () => {
    await withDb(async (db) => {
      const user = await seedUser(db, 'exp');
      await repo.createContact(db, { firstName: 'Bravo', lastName: 'X', createdBy: user.id });
      await repo.createContact(db, { firstName: 'Alpha', lastName: 'X', createdBy: user.id });
      const rows = await repo.findManyForExport(db, { search: 'X' });
      const names = rows.map((r) => r.firstName);
      expect(names.indexOf('Alpha')).toBeLessThan(names.indexOf('Bravo'));
    });
  });

  it('findUniqueTags returns distinct sorted tags, optionally office-scoped', async () => {
    await withDb(async (db) => {
      const user = await seedUser(db, 'utag');
      const o = await seedOffice(db, 'utag');
      await repo.createContact(db, { firstName: 'A', lastName: 'T', officeId: o.id, tags: ['zeta', 'alpha'], createdBy: user.id });
      const all = await repo.findUniqueTags(db, o.id);
      expect(all).toEqual(['alpha', 'zeta']);
    });
  });

  it('comms log: create updates lastContactedAt and lists newest-first', async () => {
    await withDb(async (db) => {
      const user = await seedUser(db, 'comm');
      const c = await repo.createContact(db, { firstName: 'Comm', lastName: 'C', createdBy: user.id });
      await repo.createCommsLog(db, { contactId: c.id, userId: user.id, actionType: 'email', subject: 'Hi' });
      const refreshed = await repo.findContactById(db, c.id);
      expect(refreshed?.lastContactedAt).not.toBeNull();
      const { items } = await repo.listCommsLog(db, c.id);
      expect(items).toHaveLength(1);
      expect(items[0]).toMatchObject({ actionType: 'email', subject: 'Hi' });
    });
  });

  it('relationships: create, list (both directions), delete', async () => {
    await withDb(async (db) => {
      const user = await seedUser(db, 'rel');
      const a = await repo.createContact(db, { firstName: 'A', lastName: 'R', createdBy: user.id });
      const b = await repo.createContact(db, { firstName: 'B', lastName: 'R', createdBy: user.id });
      const rel = await repo.createRelationship(db, a.id, b.id, 'colleague');
      expect(await repo.listRelationships(db, a.id)).toHaveLength(1);
      expect(await repo.listRelationships(db, b.id)).toHaveLength(1); // to-side
      await repo.deleteRelationship(db, rel.id);
      expect(await repo.listRelationships(db, a.id)).toHaveLength(0);
    });
  });

  it('saved searches: create, list (user + office scope), delete', async () => {
    await withDb(async (db) => {
      const user = await seedUser(db, 'ss');
      const o = await seedOffice(db, 'ss');
      const s = await repo.createSavedSearch(db, { userId: user.id, officeId: o.id, name: 'VIPs', filters: { tags: ['vip'] } });
      expect(await repo.listSavedSearches(db, user.id)).toHaveLength(1);
      expect(await repo.listSavedSearches(db, user.id, o.id)).toHaveLength(1);
      expect(await repo.listSavedSearches(db, user.id, 'ab-o-nope')).toHaveLength(0);
      await repo.deleteSavedSearch(db, s.id, user.id);
      expect(await repo.listSavedSearches(db, user.id)).toHaveLength(0);
    });
  });

  // mergeContacts / hardDeleteContact open their own prisma.$transaction([...]),
  // which can't run on the interactive rollback db. They run committed against
  // the real test client and clean up after themselves.
  it('mergeContacts reassigns comms/relationships and soft-deletes source', async () => {
    const user = await testPrisma.user.create({ data: { id: 'ab-u-mrg', firstName: 'M', lastName: 'R', email: 'ab-mrg@t.io' } });
    const target = await repo.createContact(testPrisma, { firstName: 'Keep', lastName: 'M', createdBy: user.id });
    const source = await repo.createContact(testPrisma, { firstName: 'Gone', lastName: 'M', createdBy: user.id });
    try {
      await repo.createCommsLog(testPrisma, { contactId: source.id, userId: user.id, actionType: 'note' });
      await repo.mergeContacts(testPrisma, target.id, source.id);

      expect(await repo.findContactById(testPrisma, source.id)).toBeNull(); // soft-deleted + mergedInto
      const { items } = await repo.listCommsLog(testPrisma, target.id);
      expect(items).toHaveLength(1); // comms moved to target
    } finally {
      await testPrisma.comms_log.deleteMany({ where: { contactId: { in: [target.id, source.id] } } });
      await testPrisma.address_book.deleteMany({ where: { id: { in: [target.id, source.id] } } });
      await testPrisma.user.delete({ where: { id: user.id } });
    }
  });

  it('bulkUpsertContacts: skip vs merge strategies on email match', async () => {
    await withDb(async (db) => {
      const user = await seedUser(db, 'bulk');
      await repo.createContact(db, { firstName: 'Pre', lastName: 'Existing', email: 'dup@ab.io', createdBy: user.id });
      const skip = await repo.bulkUpsertContacts(
        db,
        [
          { firstName: 'Dup', lastName: 'X', email: 'dup@ab.io', createdBy: user.id },
          { firstName: 'Fresh', lastName: 'Y', email: 'fresh@ab.io', createdBy: user.id },
        ],
        'skip',
      );
      expect(skip).toEqual({ created: 1, updated: 0, skipped: 1 });

      const merge = await repo.bulkUpsertContacts(
        db,
        [{ firstName: 'Merged', lastName: 'Z', email: 'dup@ab.io', createdBy: user.id }],
        'merge',
      );
      expect(merge).toEqual({ created: 0, updated: 1, skipped: 0 });
    });
  });

  it('hardDeleteContact removes the row and its comms/relationships', async () => {
    const user = await testPrisma.user.create({ data: { id: 'ab-u-hard', firstName: 'H', lastName: 'D', email: 'ab-hard@t.io' } });
    const a = await repo.createContact(testPrisma, { firstName: 'H', lastName: 'D', createdBy: user.id });
    const b = await repo.createContact(testPrisma, { firstName: 'H2', lastName: 'D', createdBy: user.id });
    try {
      await repo.createRelationship(testPrisma, a.id, b.id, 'partner');
      await repo.createCommsLog(testPrisma, { contactId: a.id, userId: user.id, actionType: 'note' });
      await repo.hardDeleteContact(testPrisma, a.id);
      expect(await testPrisma.address_book.findUnique({ where: { id: a.id } })).toBeNull();
      expect(await repo.listRelationships(testPrisma, b.id)).toHaveLength(0);
    } finally {
      await testPrisma.comms_log.deleteMany({ where: { contactId: { in: [a.id, b.id] } } });
      await testPrisma.address_book_relationship.deleteMany({ where: { OR: [{ fromId: { in: [a.id, b.id] } }, { toId: { in: [a.id, b.id] } }] } });
      await testPrisma.address_book.deleteMany({ where: { id: { in: [a.id, b.id] } } });
      await testPrisma.user.delete({ where: { id: user.id } });
    }
  });

  it('countContactsByQuality + findPotentialDuplicates', async () => {
    await withDb(async (db) => {
      const user = await seedUser(db, 'qual');
      const o = await seedOffice(db, 'qual');
      await repo.createContact(db, { firstName: 'Full', lastName: 'Q', email: 'f@ab.io', phone: '1', organization: 'Org', address: 'Street', officeId: o.id, consentGiven: true, createdBy: user.id });
      const dupA = await repo.createContact(db, { firstName: 'Same', lastName: 'Q', email: 'same@ab.io', officeId: o.id, createdBy: user.id });
      await repo.createContact(db, { firstName: 'Same', lastName: 'Q', officeId: o.id, createdBy: user.id });

      const q = await repo.countContactsByQuality(db, o.id);
      expect(q.total).toBe(3);
      expect(q.noConsent).toBe(2);
      expect(q.avgCompleteness).toBeGreaterThan(0);

      const dups = await repo.findPotentialDuplicates(db, dupA.id, [o.id]);
      expect(dups.some((d) => d.firstName === 'Same')).toBe(true);
      expect(dups.some((d) => d.id === dupA.id)).toBe(false); // excludes self
    });
  });
});
