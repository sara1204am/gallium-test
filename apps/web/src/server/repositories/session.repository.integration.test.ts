import { it, expect } from 'vitest';
import type { PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { describeIntegration, withRollback } from '@/test/integration';
import * as repo from './session.repository';

// Most fns type `Db = PrismaClient | TransactionClient` and pass tx through.
// `listActiveSessions` types its arg as PrismaClient but is a plain findMany, so
// the cast runs fine inside the rolled-back tx. Prefix: `se-`.

const asDb = (tx: unknown) => tx as unknown as PrismaClient;
const future = () => new Date(Date.now() + 60 * 60 * 1000);
const past = () => new Date(Date.now() - 60 * 60 * 1000);

async function seedUser(tx: PrismaClient) {
  const tag = randomUUID().slice(0, 8);
  return tx.user.create({
    data: { email: `se-${tag}@x.io`, username: `se-${tag}`, firstName: 'Se', lastName: 'U', status: 'active', softDelete: false, updatedAt: Date.now() },
  });
}

async function seedBeneficiary(tx: PrismaClient) {
  return tx.beneficiary.create({ data: { firstName: 'Ben', lastName: 'E', updatedAt: Date.now() } });
}

describeIntegration('session.repository (integration)', () => {
  it('upsertSession creates then bumps lastSeenAt; findSessionByFamilyId joins relations', async () => {
    await withRollback(async (tx) => {
      const u = await seedUser(asDb(tx));
      const familyId = randomUUID();
      const created = await repo.upsertSession(tx, { familyId, userId: u.id, kind: 'STAFF', userAgent: 'ua1', ipHash: 'ip1', expiresAt: future() });
      expect(created.familyId).toBe(familyId);

      const exp2 = future();
      const updated = await repo.upsertSession(tx, { familyId, kind: 'STAFF', userAgent: 'ua2', expiresAt: exp2 });
      expect(updated.userAgent).toBe('ua2');
      expect(updated.lastSeenAt.getTime()).toBeGreaterThanOrEqual(created.lastSeenAt.getTime());

      const found = await repo.findSessionByFamilyId(tx, familyId);
      expect(found!.user).toMatchObject({ id: u.id, email: u.email });
      expect(await repo.findSessionByFamilyId(tx, randomUUID())).toBeNull();
    });
  });

  it('listActiveSessions filters revoked/expired/kind and cursor-paginates by lastSeenAt', async () => {
    await withRollback(async (tx) => {
      const u = await seedUser(asDb(tx));
      const live1 = randomUUID();
      const live2 = randomUUID();
      await repo.upsertSession(tx, { familyId: live1, userId: u.id, kind: 'STAFF', expiresAt: future() });
      await repo.upsertSession(tx, { familyId: live2, userId: u.id, kind: 'STAFF', expiresAt: future() });
      // expired + revoked + wrong-kind rows must be excluded.
      await repo.upsertSession(tx, { familyId: randomUUID(), userId: u.id, kind: 'STAFF', expiresAt: past() });
      const revoked = randomUUID();
      await repo.upsertSession(tx, { familyId: revoked, userId: u.id, kind: 'STAFF', expiresAt: future() });
      await repo.revokeSessionByFamilyId(tx, revoked, 'test');
      await repo.upsertSession(tx, { familyId: randomUUID(), userId: u.id, kind: 'PORTAL', expiresAt: future() });

      const res = await repo.listActiveSessions(asDb(tx), { userId: u.id, kind: 'STAFF', limit: 50 });
      const families = res.rows.map((r) => r.familyId);
      expect(families).toContain(live1);
      expect(families).toContain(live2);
      expect(families).toHaveLength(2);

      const page = await repo.listActiveSessions(asDb(tx), { userId: u.id, kind: 'STAFF', limit: 1 });
      expect(page.rows).toHaveLength(1);
      expect(page.nextCursor).toBeTruthy();
    });
  });

  it('revokeSessionByFamilyId is idempotent (only live rows counted)', async () => {
    await withRollback(async (tx) => {
      const u = await seedUser(asDb(tx));
      const fam = randomUUID();
      await repo.upsertSession(tx, { familyId: fam, userId: u.id, kind: 'STAFF', expiresAt: future() });
      expect((await repo.revokeSessionByFamilyId(tx, fam, 'logout')).count).toBe(1);
      expect((await repo.revokeSessionByFamilyId(tx, fam, 'again')).count).toBe(0);
      const row = await repo.findSessionByFamilyId(tx, fam);
      expect(row!.revokedReason).toBe('logout'); // original reason kept
    });
  });

  it('revokeAllSessionsForUser is kind-scoped; PORTAL untouched by STAFF revoke', async () => {
    await withRollback(async (tx) => {
      const u = await seedUser(asDb(tx));
      await repo.upsertSession(tx, { familyId: randomUUID(), userId: u.id, kind: 'STAFF', expiresAt: future() });
      await repo.upsertSession(tx, { familyId: randomUUID(), userId: u.id, kind: 'STAFF', expiresAt: future() });
      const portalFam = randomUUID();
      await repo.upsertSession(tx, { familyId: portalFam, userId: u.id, kind: 'PORTAL', expiresAt: future() });

      expect((await repo.revokeAllSessionsForUser(tx, u.id, 'STAFF', 'logout-all')).count).toBe(2);
      const portal = await repo.findSessionByFamilyId(tx, portalFam);
      expect(portal!.revokedAt).toBeNull();
    });
  });

  it('revokeAllSessionsForBeneficiary revokes the beneficiary PORTAL sessions', async () => {
    await withRollback(async (tx) => {
      const b = await seedBeneficiary(asDb(tx));
      await repo.upsertSession(tx, { familyId: randomUUID(), beneficiaryId: b.id, kind: 'PORTAL', expiresAt: future() });
      await repo.upsertSession(tx, { familyId: randomUUID(), beneficiaryId: b.id, kind: 'PORTAL', expiresAt: future() });
      expect((await repo.revokeAllSessionsForBeneficiary(tx, b.id, 'PORTAL', 'logout-all')).count).toBe(2);
      expect((await repo.revokeAllSessionsForBeneficiary(tx, b.id, 'PORTAL', 'again')).count).toBe(0);
    });
  });
});
