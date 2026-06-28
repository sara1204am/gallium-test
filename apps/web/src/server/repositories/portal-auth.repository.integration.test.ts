import { it, expect } from 'vitest';
import { describeIntegration, withRollback } from '@/test/integration';
import type { Prisma, PrismaClient } from '@prisma/client';
import * as repo from './portal-auth.repository';

// File-scoped `pa-…` id prefixes keep us clear of unique-constraint contention
// with sibling integration files running in parallel. The repo fns are typed
// `db: PrismaClient | Prisma.TransactionClient`, so the rollback `tx` already
// satisfies the param — no cast needed here (unlike address-book).
type Tx = Prisma.TransactionClient;
const asDb = (tx: Tx) => tx as unknown as PrismaClient;

async function seedBeneficiary(db: PrismaClient, suffix: string, extra: Record<string, unknown> = {}) {
  return db.beneficiary.create({
    data: {
      id: `pa-b-${suffix}`,
      firstName: 'Ben',
      lastName: 'Eficiary',
      email: `pa-${suffix}@portal.io`,
      username: `pa-user-${suffix}`,
      password: 'hash',
      softDelete: false,
      updatedAt: Date.now(),
      ...extra,
    },
  });
}

describeIntegration('portal-auth.repository (integration)', () => {
  it('findByUsernameOrEmail matches username exactly and email case-insensitively', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      const b = await seedBeneficiary(db, 'lookup', { email: 'mixed@portal.io' });

      expect((await repo.findByUsernameOrEmail(db, 'pa-user-lookup'))?.id).toBe(b.id);
      // email stored lowercased; query upper-cases → still resolves
      expect((await repo.findByUsernameOrEmail(db, 'MIXED@PORTAL.IO'))?.id).toBe(b.id);
      // trims surrounding whitespace
      expect((await repo.findByUsernameOrEmail(db, '  pa-user-lookup  '))?.id).toBe(b.id);
      expect(await repo.findByUsernameOrEmail(db, 'nope-missing')).toBeNull();
    });
  });

  it('soft-deleted beneficiary never resolves via lookups', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      const b = await seedBeneficiary(db, 'del', { softDelete: true });
      expect(await repo.findById(db, b.id)).toBeNull();
      expect(await repo.findByUsernameOrEmail(db, 'pa-user-del')).toBeNull();
      expect(await repo.isEmailTaken(db, 'pa-del@portal.io')).toBe(false);
      expect(await repo.isUsernameTaken(db, 'pa-user-del')).toBe(false);
    });
  });

  it('isEmailTaken / isUsernameTaken report live rows', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      await seedBeneficiary(db, 'taken');
      expect(await repo.isEmailTaken(db, 'PA-TAKEN@portal.io')).toBe(true); // lowercased
      expect(await repo.isUsernameTaken(db, 'pa-user-taken')).toBe(true);
      expect(await repo.isEmailTaken(db, 'free@portal.io')).toBe(false);
      expect(await repo.isUsernameTaken(db, 'free-user')).toBe(false);
    });
  });

  it('firstOfficeId returns the oldest live office', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      const old = await db.office.create({
        data: { id: 'pa-o-old', code: 'pa-old', name: 'Old', createdAt: new Date('2020-01-01'), softDelete: false },
      });
      await db.office.create({
        data: { id: 'pa-o-new', code: 'pa-new', name: 'New', createdAt: new Date('2025-01-01'), softDelete: false },
      });
      expect(await repo.firstOfficeId(db)).toBe(old.id);
    });
  });

  it('createBeneficiarySelfSignup lowercases email and lands pending_verification', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      const { id } = await repo.createBeneficiarySelfSignup(db, {
        firstName: 'Self', lastName: 'Signup', email: 'SELF@portal.io',
        username: 'pa-self', passwordHash: 'h', preferredLanguage: 'es', officeId: null,
      });
      const row = await repo.findById(db, id);
      expect(row).toMatchObject({
        email: 'self@portal.io', username: 'pa-self', status: 'pending_verification',
        emailVerified: false, onboardingCompletedAt: null,
      });
    });
  });

  it('invitation: find active by hash, then consume binds creds + verifies + activates', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      const b = await seedBeneficiary(db, 'inv', { status: 'pending_verification', emailVerified: false });
      const inv = await db.portal_invitation.create({
        data: {
          beneficiaryId: b.id, codeHash: 'pa-inv-hash', email: 'pa-inv@portal.io',
          expiresAt: new Date(Date.now() + 86_400_000),
        },
      });
      expect((await repo.findActiveInvitationByHash(db, 'pa-inv-hash'))?.id).toBe(inv.id);

      await repo.consumeInvitation(db, {
        invitationId: inv.id, beneficiaryId: b.id, username: 'pa-inv-new', passwordHash: 'newhash',
      });
      // consumed invitations no longer resolve
      expect(await repo.findActiveInvitationByHash(db, 'pa-inv-hash')).toBeNull();
      const after = await repo.findById(db, b.id);
      expect(after).toMatchObject({ username: 'pa-inv-new', emailVerified: true, status: 'active' });
    });
  });

  it('findActiveInvitationByHash ignores expired / revoked', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      const b = await seedBeneficiary(db, 'invx');
      await db.portal_invitation.create({
        data: { beneficiaryId: b.id, codeHash: 'pa-exp', email: 'x@portal.io', expiresAt: new Date(Date.now() - 1000) },
      });
      await db.portal_invitation.create({
        data: {
          beneficiaryId: b.id, codeHash: 'pa-rev', email: 'x@portal.io',
          expiresAt: new Date(Date.now() + 86_400_000), revokedAt: new Date(),
        },
      });
      expect(await repo.findActiveInvitationByHash(db, 'pa-exp')).toBeNull();
      expect(await repo.findActiveInvitationByHash(db, 'pa-rev')).toBeNull();
    });
  });

  it('email verification: create → find → consume flips verified+active', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      const b = await seedBeneficiary(db, 'ev', { status: 'pending_verification', emailVerified: false });
      await repo.createEmailVerification(db, b.id, 'pa-ev-tok', new Date(Date.now() + 86_400_000));
      const found = await repo.findActiveEmailVerification(db, 'pa-ev-tok');
      expect(found?.beneficiaryId).toBe(b.id);

      await repo.consumeEmailVerification(db, found!.id, b.id);
      expect(await repo.findActiveEmailVerification(db, 'pa-ev-tok')).toBeNull(); // consumed
      expect(await repo.findById(db, b.id)).toMatchObject({ emailVerified: true, status: 'active' });
    });
  });

  it('invalidateEmailVerifications consumes outstanding tokens', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      const b = await seedBeneficiary(db, 'inv-ev');
      await repo.createEmailVerification(db, b.id, 'pa-inv-ev-tok', new Date(Date.now() + 86_400_000));
      await repo.invalidateEmailVerifications(db, b.id);
      expect(await repo.findActiveEmailVerification(db, 'pa-inv-ev-tok')).toBeNull();
    });
  });

  it('password reset: create → find → consume sets hash, bumps session, clears lockout', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      const b = await seedBeneficiary(db, 'pr', { sessionVersion: 3, failedLoginCount: 4, lockedUntil: new Date() });
      await repo.createPasswordReset(db, b.id, 'pa-pr-tok', new Date(Date.now() + 3_600_000));
      const found = await repo.findActivePasswordReset(db, 'pa-pr-tok');
      expect(found?.beneficiaryId).toBe(b.id);

      await repo.consumePasswordReset(db, found!.id, b.id, 'reset-hash');
      expect(await repo.findActivePasswordReset(db, 'pa-pr-tok')).toBeNull();
      const after = await db.beneficiary.findUnique({ where: { id: b.id } });
      expect(after).toMatchObject({ password: 'reset-hash', sessionVersion: 4, failedLoginCount: 0, lockedUntil: null });
    });
  });

  it('session/login bookkeeping: set password, bump version, record login/failed, lockout', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      const b = await seedBeneficiary(db, 'sess', { sessionVersion: 0, failedLoginCount: 2 });

      await repo.setPasswordAndBumpSession(db, b.id, 'changed-hash');
      expect((await db.beneficiary.findUnique({ where: { id: b.id } }))).toMatchObject({
        password: 'changed-hash', sessionVersion: 1,
      });

      await repo.bumpSessionVersion(db, b.id);
      expect((await db.beneficiary.findUnique({ where: { id: b.id } }))?.sessionVersion).toBe(2);

      await repo.recordFailedLogin(db, b.id, 5);
      expect((await db.beneficiary.findUnique({ where: { id: b.id } }))?.failedLoginCount).toBe(5);

      const until = new Date(Date.now() + 600_000);
      await repo.setLockout(db, b.id, until);
      expect((await db.beneficiary.findUnique({ where: { id: b.id } }))?.lockedUntil).not.toBeNull();

      await repo.recordLogin(db, b.id);
      const after = await db.beneficiary.findUnique({ where: { id: b.id } });
      expect(after).toMatchObject({ failedLoginCount: 0, lockedUntil: null, lastFailedLoginAt: null });
      expect(after?.lastLoginAt).not.toBeNull();
    });
  });
});
