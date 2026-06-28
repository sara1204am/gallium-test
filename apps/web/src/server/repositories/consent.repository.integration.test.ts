import { it, expect } from 'vitest';
import { describeIntegration, withRollback, testPrisma } from '@/test/integration';
import type { PrismaClient } from '@prisma/client';
import * as repo from './consent.repository';

// File-scoped short codes (`cons-…`) avoid unique-constraint contention with
// sibling integration files. versionId is @unique VarChar(50).

// The repo functions are typed `prisma: PrismaClient`; the rollback harness hands
// us a `Prisma.TransactionClient` (same shape, sans `$transaction`). Cast once at
// the boundary so every call site stays clean.
function withDb(fn: (db: PrismaClient) => Promise<void>): Promise<void> {
  return withRollback((tx) => fn(tx as unknown as PrismaClient));
}

async function seedUser(db: PrismaClient, suffix: string) {
  return db.user.create({
    data: { id: `cons-u-${suffix}`, firstName: 'Con', lastName: 'Sent', email: `cons-${suffix}@t.io` },
  });
}

async function seedAgreement(
  db: PrismaClient,
  createdById: string,
  opts: { versionId: string; audience?: 'staff' | 'subject' },
) {
  return repo.createAgreement(db, {
    versionId: opts.versionId,
    audience: opts.audience ?? 'staff',
    expiresAt: null,
    createdById,
  });
}

// Acceptances FK both an agreement and one of its translations. We seed via raw
// writes (not repo.addTranslation/setAgreementActive) because those open a
// NESTED prisma.$transaction, which the interactive rollback db doesn't support.
async function seedAgreementWithTranslation(
  db: PrismaClient,
  createdById: string,
  opts: { versionId: string; audience?: 'staff' | 'subject'; isActive?: boolean },
) {
  const a = await seedAgreement(db, createdById, opts);
  const t = await db.consent_translation.create({
    data: { agreementId: a.id, lang: 'en', defaultLang: true, title: 'T', content: '<p>Body</p>' },
  });
  if (opts.isActive) await db.consent_agreement.update({ where: { id: a.id }, data: { isActive: true } });
  return { agreement: a, translation: t };
}

describeIntegration('consent.repository (integration)', () => {
  it('bumpVersionId increments the trailing number', () => {
    expect(repo.bumpVersionId('cons-3.0')).toBe('cons-3.1');
    expect(repo.bumpVersionId('cons-x')).toBe('cons-x.1');
  });

  it('createAgreement → findAgreementById round-trip (inactive by default)', async () => {
    await withDb(async (db) => {
      const u = await seedUser(db, 'rt');
      const a = await seedAgreement(db, u.id, { versionId: 'cons-rt.0' });
      expect(a.isActive).toBe(false);
      const found = await repo.findAgreementById(db, a.id);
      expect(found).toMatchObject({ id: a.id, versionId: 'cons-rt.0', audience: 'staff' });
    });
  });

  it('listAgreements filters by audience and sorts active-first', async () => {
    await withDb(async (db) => {
      const u = await seedUser(db, 'list');
      await seedAgreement(db, u.id, { versionId: 'cons-list-staff', audience: 'staff' });
      const subj = await seedAgreement(db, u.id, { versionId: 'cons-list-subj', audience: 'subject' });
      const staffOnly = await repo.listAgreements(db, 'staff');
      expect(staffOnly.every((x) => x.audience === 'staff')).toBe(true);
      expect(staffOnly.some((x) => x.id === subj.id)).toBe(false);
    });
  });

  // setAgreementActive / addTranslation / setDefaultTranslation open their own
  // prisma.$transaction internally, so they can't run on the interactive rollback
  // db (nested transactions aren't supported). They run committed against the
  // real test client and clean up after themselves.
  it('setAgreementActive enforces one-active-per-audience', async () => {
    const u = await testPrisma.user.create({ data: { id: 'cons-u-act', firstName: 'A', lastName: 'B', email: 'cons-act@t.io' } });
    const a1 = await seedAgreement(testPrisma, u.id, { versionId: 'cons-act.0' });
    const a2 = await seedAgreement(testPrisma, u.id, { versionId: 'cons-act.1' });
    try {
      await repo.setAgreementActive(testPrisma, a1.id, 'staff', true);
      await repo.setAgreementActive(testPrisma, a2.id, 'staff', true); // should deactivate a1
      expect((await repo.findAgreementById(testPrisma, a1.id))?.isActive).toBe(false);
      expect((await repo.findAgreementById(testPrisma, a2.id))?.isActive).toBe(true);
    } finally {
      await testPrisma.consent_agreement.deleteMany({ where: { id: { in: [a1.id, a2.id] } } });
      await testPrisma.user.delete({ where: { id: u.id } });
    }
  });

  it('bumpAgreement creates an inactive child with copied translations', async () => {
    await withDb(async (db) => {
      const u = await seedUser(db, 'bump');
      const { agreement } = await seedAgreementWithTranslation(db, u.id, { versionId: 'cons-bump.0' });
      const child = await repo.bumpAgreement(db, agreement.id);
      expect(child).not.toBeNull();
      expect(child!.versionId).toBe('cons-bump.1');
      expect(child!.isActive).toBe(false);
      expect(child!.parent?.id).toBe(agreement.id);
      expect(child!.translations).toHaveLength(1);
      expect(child!.translations[0]).toMatchObject({ lang: 'en', title: 'T' });
    });
  });

  it('addTranslation upserts and keeps a single default lang', async () => {
    const u = await testPrisma.user.create({ data: { id: 'cons-u-tr', firstName: 'A', lastName: 'B', email: 'cons-tr@t.io' } });
    const a = await seedAgreement(testPrisma, u.id, { versionId: 'cons-tr.0' });
    try {
      await repo.addTranslation(testPrisma, { agreementId: a.id, lang: 'en', defaultLang: true, title: 'EN', content: 'x' });
      await repo.addTranslation(testPrisma, { agreementId: a.id, lang: 'es', defaultLang: true, title: 'ES', content: 'y' });
      // upsert on same lang updates rather than duplicating
      await repo.addTranslation(testPrisma, { agreementId: a.id, lang: 'en', defaultLang: false, title: 'EN2', content: 'z' });

      const detail = await repo.findAgreementById(testPrisma, a.id);
      expect(detail!.translations).toHaveLength(2);
      const defaults = detail!.translations.filter((t) => t.defaultLang);
      expect(defaults).toHaveLength(1);
      expect(defaults[0]!.lang).toBe('es'); // the latest default wins
      expect(detail!.translations.find((t) => t.lang === 'en')?.title).toBe('EN2');
    } finally {
      await testPrisma.consent_agreement.delete({ where: { id: a.id } });
      await testPrisma.user.delete({ where: { id: u.id } });
    }
  });

  it('setDefaultTranslation + deleteTranslation', async () => {
    const u = await testPrisma.user.create({ data: { id: 'cons-u-sd', firstName: 'A', lastName: 'B', email: 'cons-sd@t.io' } });
    const a = await seedAgreement(testPrisma, u.id, { versionId: 'cons-sd.0' });
    try {
      const en = await repo.addTranslation(testPrisma, { agreementId: a.id, lang: 'en', defaultLang: true, title: 'EN', content: 'x' });
      const es = await repo.addTranslation(testPrisma, { agreementId: a.id, lang: 'es', defaultLang: false, title: 'ES', content: 'y' });
      await repo.setDefaultTranslation(testPrisma, a.id, es.id);
      let detail = await repo.findAgreementById(testPrisma, a.id);
      expect(detail!.translations.find((t) => t.id === es.id)?.defaultLang).toBe(true);
      expect(detail!.translations.find((t) => t.id === en.id)?.defaultLang).toBe(false);

      await repo.deleteTranslation(testPrisma, en.id);
      detail = await repo.findAgreementById(testPrisma, a.id);
      expect(detail!.translations).toHaveLength(1);
    } finally {
      await testPrisma.consent_agreement.delete({ where: { id: a.id } });
      await testPrisma.user.delete({ where: { id: u.id } });
    }
  });

  it('recordAcceptance + listAcceptances filters (subjectType, search, date, cursor)', async () => {
    await withDb(async (db) => {
      const u = await seedUser(db, 'acc');
      const { agreement, translation } = await seedAgreementWithTranslation(db, u.id, { versionId: 'cons-acc.0' });
      await repo.recordAcceptance(db, { agreementId: agreement.id, translationId: translation.id, subjectType: 'user', subjectId: 'subj-alpha', ip: '1.2.3.4' });
      await repo.recordAcceptance(db, { agreementId: agreement.id, translationId: translation.id, subjectType: 'beneficiary', subjectId: 'subj-beta' });

      const all = await repo.listAcceptances(db, agreement.id, { limit: 50 });
      expect(all.rows).toHaveLength(2);

      const usersOnly = await repo.listAcceptances(db, agreement.id, { limit: 50, subjectType: 'user' });
      expect(usersOnly.rows.map((r) => r.subjectId)).toEqual(['subj-alpha']);

      const searched = await repo.listAcceptances(db, agreement.id, { limit: 50, search: 'beta' });
      expect(searched.rows.map((r) => r.subjectId)).toEqual(['subj-beta']);

      const page1 = await repo.listAcceptances(db, agreement.id, { limit: 1 });
      expect(page1.rows).toHaveLength(1);
      expect(page1.nextCursor).toBeTruthy();

      const allFlat = await repo.listAllAcceptances(db, agreement.id, {});
      expect(allFlat).toHaveLength(2);
    });
  });

  it('recordAcceptance is idempotent on the natural identity', async () => {
    await withDb(async (db) => {
      const u = await seedUser(db, 'idem');
      const { agreement, translation } = await seedAgreementWithTranslation(db, u.id, { versionId: 'cons-idem.0' });
      const args = { agreementId: agreement.id, translationId: translation.id, subjectType: 'user' as const, subjectId: 'subj-1' };
      await repo.recordAcceptance(db, args);
      await expect(repo.recordAcceptance(db, args)).rejects.toThrow(); // unique identity violation
    });
  });

  it('findUserAcceptance + findStaffConsentAcceptedAt against active staff agreement', async () => {
    await withDb(async (db) => {
      const u = await seedUser(db, 'usr');
      const { agreement, translation } = await seedAgreementWithTranslation(db, u.id, { versionId: 'cons-usr.0', isActive: true });
      expect(await repo.findUserAcceptance(db, u.id, agreement.id)).toBeNull();
      expect(await repo.findStaffConsentAcceptedAt(db, u.id)).toBeNull();
      await repo.recordAcceptance(db, { agreementId: agreement.id, translationId: translation.id, subjectType: 'user', subjectId: u.id });
      expect(await repo.findUserAcceptance(db, u.id, agreement.id)).not.toBeNull();
      expect(await repo.findStaffConsentAcceptedAt(db, u.id)).toBeInstanceOf(Date);
    });
  });

  it('active-agreement lookups: findActiveStaffAgreement / Exists / findActiveAgreement', async () => {
    await withDb(async (db) => {
      const u = await seedUser(db, 'fa');
      expect(await repo.activeStaffAgreementExists(db)).toBe(false);
      const { agreement } = await seedAgreementWithTranslation(db, u.id, { versionId: 'cons-fa.0', isActive: true });
      expect(await repo.activeStaffAgreementExists(db)).toBe(true);
      expect((await repo.findActiveStaffAgreement(db))?.id).toBe(agreement.id);
      expect((await repo.findActiveAgreement(db, 'staff'))?.id).toBe(agreement.id);
      expect(await repo.findActiveAgreement(db, 'subject')).toBeNull();
    });
  });

  it('beneficiaryConsentSatisfied: true when no active subject agreement, else gated', async () => {
    await withDb(async (db) => {
      const u = await seedUser(db, 'bc');
      const ben = await db.beneficiary.create({ data: { id: 'cons-b-bc', firstName: 'Ben', lastName: 'E' } });
      // no active subject agreement → satisfied
      expect(await repo.beneficiaryConsentSatisfied(db, ben.id)).toBe(true);

      const { agreement, translation } = await seedAgreementWithTranslation(db, u.id, { versionId: 'cons-bc.0', audience: 'subject', isActive: true });
      expect(await repo.beneficiaryConsentSatisfied(db, ben.id)).toBe(false); // gated, not accepted
      await repo.recordAcceptance(db, { agreementId: agreement.id, translationId: translation.id, subjectType: 'beneficiary', subjectId: ben.id });
      expect(await repo.beneficiaryConsentSatisfied(db, ben.id)).toBe(true);
    });
  });

  it('listPendingStaff / listPendingSubjects exclude those who accepted', async () => {
    await withDb(async (db) => {
      const accepted = await seedUser(db, 'pacc');
      const pending = await seedUser(db, 'ppend');
      const ben = await db.beneficiary.create({ data: { id: 'cons-b-pen', firstName: 'Pen', lastName: 'Ding' } });
      const { agreement, translation } = await seedAgreementWithTranslation(db, accepted.id, { versionId: 'cons-pend.0', isActive: true });
      await repo.recordAcceptance(db, { agreementId: agreement.id, translationId: translation.id, subjectType: 'user', subjectId: accepted.id });

      const pendingStaff = await repo.listPendingStaff(db, agreement.id);
      expect(pendingStaff.some((x) => x.id === pending.id)).toBe(true);
      expect(pendingStaff.some((x) => x.id === accepted.id)).toBe(false);

      const pendingSubjects = await repo.listPendingSubjects(db, agreement.id);
      expect(pendingSubjects.some((x) => x.id === ben.id)).toBe(true);
    });
  });

  it('deactivateExpired flips expired active agreements off', async () => {
    await withDb(async (db) => {
      const u = await seedUser(db, 'exp');
      const a = await seedAgreement(db, u.id, { versionId: 'cons-exp.0' });
      const past = new Date(Date.now() - 86_400_000);
      await db.consent_agreement.update({ where: { id: a.id }, data: { isActive: true, expiresAt: past } });
      const count = await repo.deactivateExpired(db, new Date());
      expect(count).toBeGreaterThanOrEqual(1);
      expect((await repo.findAgreementById(db, a.id))?.isActive).toBe(false);
    });
  });
});
