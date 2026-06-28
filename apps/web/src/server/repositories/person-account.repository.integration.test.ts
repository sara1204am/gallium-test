import { describe, it, expect } from 'vitest';
import type { PrismaClient, Prisma } from '@prisma/client';
import { describeIntegration, withRollback, testPrisma } from '@/test/integration';
import * as repo from './person-account.repository';

// Repo fns are typed `PrismaClient`; the harness gives a TransactionClient.
// Runtime-compatible, so cast once per test. Rollback isolates each test →
// short static `pa-*` values never collide.
const asDb = (tx: Prisma.TransactionClient) => tx as unknown as PrismaClient;

// person_account.beneficiaryId is a required FK → seed a beneficiary parent.
async function seedBeneficiary(tx: Prisma.TransactionClient, tag: string): Promise<string> {
  const b = await tx.beneficiary.create({
    data: { firstName: `pa-${tag}`, updatedAt: Date.now() },
    select: { id: true },
  });
  return b.id;
}

describeIntegration('person-account.repository (integration)', () => {
  it('create → findById/findActiveByEmail/findByBeneficiaryId round-trip', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      const beneficiaryId = await seedBeneficiary(tx, 'rt');
      const created = await repo.create(db, {
        beneficiaryId,
        email: 'PA-RT@Ex.com', // mixed case → stored lowercase
        phone: '555',
      });
      expect(created.id).toBeTruthy();
      expect(created.status).toBe('active');
      expect(created.email).toBe('pa-rt@ex.com');

      expect(await repo.findById(db, created.id)).toMatchObject({ id: created.id });
      // findActiveByEmail is case-insensitive.
      expect(await repo.findActiveByEmail(db, 'pa-rt@EX.COM')).toMatchObject({ id: created.id });
      expect(await repo.findActiveByEmail(db, 'nobody@ex.com')).toBeNull();
      expect(await repo.findByBeneficiaryId(db, beneficiaryId)).toMatchObject({ id: created.id });
    });
  });

  it('setStatus suspends + bumps passwordChangedAt; markLogin stamps lastLoginAt', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      const beneficiaryId = await seedBeneficiary(tx, 'st');
      const created = await repo.create(db, { beneficiaryId, email: 'pa-st@ex.com' });
      expect(created.passwordChangedAt).toBeNull();

      const suspended = await repo.setStatus(db, created.id, 'suspended');
      expect(suspended.status).toBe('suspended');
      expect(suspended.passwordChangedAt).toBeInstanceOf(Date);

      await repo.markLogin(db, created.id);
      expect((await repo.findById(db, created.id))?.lastLoginAt).toBeInstanceOf(Date);
    });
  });

  it('softDelete hides from findById/findActiveByEmail', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      const beneficiaryId = await seedBeneficiary(tx, 'del');
      const created = await repo.create(db, { beneficiaryId, email: 'pa-del@ex.com' });

      await repo.softDelete(db, created.id);
      expect(await repo.findById(db, created.id)).toBeNull();
      expect(await repo.findActiveByEmail(db, 'pa-del@ex.com')).toBeNull();
      // findByBeneficiaryId is a findUnique → does NOT filter softDelete.
      expect(await repo.findByBeneficiaryId(db, beneficiaryId)).toMatchObject({ status: 'suspended' });
    });
  });

  it('magic link create → find unconsumed → consume', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      const beneficiaryId = await seedBeneficiary(tx, 'ml');
      const acct = await repo.create(db, { beneficiaryId, email: 'pa-ml@ex.com' });

      const link = await repo.createMagicLink(db, {
        personAccountId: acct.id,
        tokenHash: 'pa-ml-token',
        expiresAt: new Date(Date.now() + 60_000),
        ipAddress: '1.2.3.4',
      });
      expect(link.id).toBeTruthy();

      const found = await repo.findUnconsumedMagicLink(db, 'pa-ml-token');
      expect(found).toMatchObject({ id: link.id, personAccountId: acct.id });

      await repo.consumeMagicLink(db, link.id);
      expect(await repo.findUnconsumedMagicLink(db, 'pa-ml-token')).toBeNull();

      // Expired link is never returned.
      await repo.createMagicLink(db, {
        personAccountId: acct.id,
        tokenHash: 'pa-ml-expired',
        expiresAt: new Date(Date.now() - 1000),
        ipAddress: null,
      });
      expect(await repo.findUnconsumedMagicLink(db, 'pa-ml-expired')).toBeNull();
    });
  });

  it('OTP create → findActive → incrementAttempts → consume', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      const beneficiaryId = await seedBeneficiary(tx, 'otp');
      const acct = await repo.create(db, { beneficiaryId, email: 'pa-otp@ex.com' });

      const otp = await repo.createOtp(db, {
        personAccountId: acct.id,
        codeHash: 'pa-otp-hash',
        destination: '+34555',
        channel: 'sms',
        expiresAt: new Date(Date.now() + 60_000),
      });
      expect(otp.id).toBeTruthy();

      const active = await repo.findActiveOtp(db, acct.id);
      expect(active).toMatchObject({ id: otp.id, attemptCount: 0, channel: 'sms' });

      const bumped = await repo.incrementOtpAttempts(db, otp.id);
      expect(bumped.attemptCount).toBe(1);

      await repo.consumeOtp(db, otp.id);
      expect(await repo.findActiveOtp(db, acct.id)).toBeNull();
    });
  });

  // ponytail: listForAdmin calls prisma.$transaction([...]) internally, which a
  // TransactionClient lacks (no nesting). Drive real testPrisma + finally cleanup.
  it('listForAdmin paginates, filters by status + q, excludes soft-deleted', async () => {
    const beneficiaryId = (
      await testPrisma.beneficiary.create({
        data: { firstName: 'pa-admin', updatedAt: Date.now() },
        select: { id: true },
      })
    ).id;
    const a = await repo.create(testPrisma, { beneficiaryId, email: 'pa-admin-uniq@ex.com', phone: '900111' });
    try {
      const byEmail = await repo.listForAdmin(testPrisma, { q: 'pa-admin-uniq', limit: 50, offset: 0 });
      expect(byEmail.total).toBe(1);
      expect(byEmail.items[0]).toMatchObject({ id: a.id });
      expect(byEmail.items[0]?.beneficiary).toMatchObject({ id: beneficiaryId });

      const byPhone = await repo.listForAdmin(testPrisma, { q: '900111', limit: 50, offset: 0 });
      expect(byPhone.items.map((i) => i.id)).toContain(a.id);

      await repo.setStatus(testPrisma, a.id, 'suspended');
      const active = await repo.listForAdmin(testPrisma, { q: 'pa-admin-uniq', status: 'active', limit: 50, offset: 0 });
      expect(active.total).toBe(0);
      const suspended = await repo.listForAdmin(testPrisma, { q: 'pa-admin-uniq', status: 'suspended', limit: 50, offset: 0 });
      expect(suspended.total).toBe(1);

      await repo.softDelete(testPrisma, a.id);
      const gone = await repo.listForAdmin(testPrisma, { q: 'pa-admin-uniq', limit: 50, offset: 0 });
      expect(gone.total).toBe(0);
    } finally {
      // Cascade deletes person_account + its magic links/otps.
      await testPrisma.beneficiary.delete({ where: { id: beneficiaryId } }).catch(() => {});
    }
  });
});
