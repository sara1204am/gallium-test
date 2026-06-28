import { describe, it, expect } from 'vitest';
import type { PrismaClient, Prisma } from '@prisma/client';
import { describeIntegration, withRollback } from '@/test/integration';
import * as repo from './user.repository';

// Repo fns are typed `PrismaClient`; the harness gives a TransactionClient.
// Runtime-compatible → cast once per test. Rollback isolates each test → the
// `email` unique constraint never collides across tests. Prefix `usr-*`.
const asDb = (tx: Prisma.TransactionClient) => tx as unknown as PrismaClient;

describeIntegration('user.repository (integration)', () => {
  it('createUser → findByEmail/findById return the full row incl. password hash + auth shape', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      const created = await repo.createUser(db, {
        email: 'usr-rt@ex.com',
        hashedPassword: 'bcrypt-hash',
        firstName: 'Ada',
        lastName: 'Lovelace',
      });
      expect(created.id).toBeTruthy();
      expect(created.status).toBe('active');
      expect(created.staffConsentAcceptedAt).toBeNull();

      const byEmail = await repo.findByEmail(db, 'usr-rt@ex.com');
      expect(byEmail).toMatchObject({ id: created.id, password: 'bcrypt-hash' });
      expect(byEmail?.roleMapping).toEqual([]);
      expect(byEmail?.userOffice).toEqual([]);

      const byId = await repo.findById(db, created.id);
      expect(byId).toMatchObject({ id: created.id, password: 'bcrypt-hash' });
      expect(await repo.findByEmail(db, 'nobody@ex.com')).toBeNull();
    });
  });

  it('safe finders omit the password hash + recovery codes', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      const created = await repo.createUser(db, { email: 'usr-safe@ex.com', hashedPassword: 'secret-hash' });

      const safe = await repo.findByEmailSafe(db, 'usr-safe@ex.com');
      expect(safe).toMatchObject({ id: created.id, email: 'usr-safe@ex.com' });
      expect((safe as Record<string, unknown>).password).toBeUndefined();
      expect((safe as Record<string, unknown>).passkeyRecoveryCodesHash).toBeUndefined();

      const safeById = await repo.findByIdSafe(db, created.id);
      expect((safeById as Record<string, unknown>).password).toBeUndefined();
    });
  });

  it('existsByEmail + updatePassword reflect state', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      const created = await repo.createUser(db, { email: 'usr-pw@ex.com', hashedPassword: 'old-hash' });
      expect(await repo.existsByEmail(db, 'usr-pw@ex.com')).toBe(true);
      expect(await repo.existsByEmail(db, 'absent@ex.com')).toBe(false);

      await repo.updatePassword(db, created.id, 'new-hash');
      expect((await repo.findById(db, created.id))?.password).toBe('new-hash');
    });
  });

  it('extractAuthClaims pulls roles[] + officeIds[] from the loaded auth shape', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      const created = await repo.createUser(db, { email: 'usr-claims@ex.com', hashedPassword: 'h' });

      const office = await tx.office.create({
        data: { code: 'usr-claims-off', name: 'O', status: true, updatedAt: Date.now() },
        select: { id: true },
      });
      const role = await tx.role.create({
        data: { name: 'usr-claims-role', updatedAt: Date.now() },
        select: { id: true },
      });
      await tx.user_office.create({
        data: { userId: created.id, officeId: office.id, updatedAt: Date.now() },
      });
      await tx.role_mapping.create({
        data: { userId: created.id, roleId: role.id, updatedAt: Date.now() },
      });

      const loaded = await repo.findByEmail(db, 'usr-claims@ex.com');
      const claims = repo.extractAuthClaims(loaded!);
      expect(claims.roles).toEqual(['usr-claims-role']);
      expect(claims.officeIds).toEqual([office.id]);
    });
  });

  it('softDelete hides the user from every finder', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      const created = await repo.createUser(db, { email: 'usr-del@ex.com', hashedPassword: 'h' });
      await tx.user.update({ where: { id: created.id }, data: { softDelete: true } });

      expect(await repo.findByEmail(db, 'usr-del@ex.com')).toBeNull();
      expect(await repo.findById(db, created.id)).toBeNull();
      expect(await repo.findByEmailSafe(db, 'usr-del@ex.com')).toBeNull();
      expect(await repo.findByIdSafe(db, created.id)).toBeNull();
      expect(await repo.existsByEmail(db, 'usr-del@ex.com')).toBe(false);
    });
  });

  it('staffConsentAcceptedAt is surfaced once an active staff agreement is accepted', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      const created = await repo.createUser(db, { email: 'usr-consent@ex.com', hashedPassword: 'h' });
      // No acceptance yet.
      expect((await repo.findById(db, created.id))?.staffConsentAcceptedAt).toBeNull();

      const agreement = await tx.consent_agreement.create({
        data: {
          versionId: 'usr-consent-v1',
          audience: 'staff',
          isActive: true,
          createdById: created.id, // FK → a real user
        },
        select: { id: true },
      });
      const translation = await tx.consent_translation.create({
        data: { agreementId: agreement.id, lang: 'en', defaultLang: true, title: 'T', content: 'C' },
        select: { id: true },
      });
      const acceptedAt = new Date('2026-01-01T00:00:00Z');
      await tx.consent_acceptance.create({
        data: {
          agreementId: agreement.id,
          translationId: translation.id,
          subjectType: 'user',
          subjectId: created.id,
          acceptedAt,
        },
      });

      expect((await repo.findById(db, created.id))?.staffConsentAcceptedAt).toEqual(acceptedAt);
      expect((await repo.findByEmailSafe(db, 'usr-consent@ex.com'))?.staffConsentAcceptedAt).toEqual(acceptedAt);
    });
  });
});
