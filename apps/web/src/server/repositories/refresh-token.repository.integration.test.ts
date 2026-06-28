import { it, expect } from 'vitest';
import type { PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { describeIntegration, withRollback } from '@/test/integration';
import * as repo from './refresh-token.repository';

// Every fn types `Db = PrismaClient | TransactionClient`, so the tx passes
// through unchanged — all run inside the rolled-back tx. Prefix: `rt-`.

const asDb = (tx: unknown) => tx as unknown as PrismaClient;
const future = () => new Date(Date.now() + 60 * 60 * 1000);

async function seedUser(tx: PrismaClient) {
  const tag = randomUUID().slice(0, 8);
  return tx.user.create({
    data: { email: `rt-${tag}@x.io`, username: `rt-${tag}`, firstName: 'Rt', lastName: 'U', status: 'active', softDelete: false, updatedAt: Date.now() },
  });
}

function tokenData(userId: string, familyId: string, hash: string): repo.CreateRefreshTokenData {
  return { userId, familyId, tokenHash: hash, userAgent: 'ua', ipHash: 'ip', expiresAt: future() };
}

describeIntegration('refresh-token.repository (integration)', () => {
  it('createRefreshToken → findByTokenHash round-trip', async () => {
    await withRollback(async (tx) => {
      const u = await seedUser(asDb(tx));
      const fam = randomUUID();
      const created = await repo.createRefreshToken(tx, tokenData(u.id, fam, 'rt-hash-1'));
      expect(created).toMatchObject({ tokenHash: 'rt-hash-1', familyId: fam, revokedAt: null });
      expect(await repo.findByTokenHash(tx, 'rt-hash-1')).toMatchObject({ id: created.id });
      expect(await repo.findByTokenHash(tx, 'rt-missing')).toBeNull();
    });
  });

  it('revokeIfActive is a single-winner optimistic guard', async () => {
    await withRollback(async (tx) => {
      const u = await seedUser(asDb(tx));
      await repo.createRefreshToken(tx, tokenData(u.id, randomUUID(), 'rt-hash-2'));
      const ts = new Date();
      expect(await repo.revokeIfActive(tx, 'rt-hash-2', 'rotated', ts)).toBe(1); // first wins
      expect(await repo.revokeIfActive(tx, 'rt-hash-2', 'rotated', ts)).toBe(0); // already revoked
      const row = await repo.findByTokenHash(tx, 'rt-hash-2');
      expect(row!.revokedReason).toBe('rotated');
    });
  });

  it('revokeIfActiveWithReplacement links the rotation chain via replacedByHash', async () => {
    await withRollback(async (tx) => {
      const u = await seedUser(asDb(tx));
      await repo.createRefreshToken(tx, tokenData(u.id, randomUUID(), 'rt-old'));
      expect(await repo.revokeIfActiveWithReplacement(tx, 'rt-old', 'rt-new', 'rotated', new Date())).toBe(1);
      expect(await repo.revokeIfActiveWithReplacement(tx, 'rt-old', 'rt-new', 'rotated', new Date())).toBe(0);
      const row = await repo.findByTokenHash(tx, 'rt-old');
      expect(row!.replacedByHash).toBe('rt-new');
    });
  });

  it('revokeFamily cascades only live tokens in the family', async () => {
    await withRollback(async (tx) => {
      const u = await seedUser(asDb(tx));
      const fam = randomUUID();
      await repo.createRefreshToken(tx, tokenData(u.id, fam, 'rt-f1'));
      await repo.createRefreshToken(tx, tokenData(u.id, fam, 'rt-f2'));
      // a pre-revoked token in the same family is not re-counted.
      await repo.createRefreshToken(tx, tokenData(u.id, fam, 'rt-f3'));
      await repo.revokeIfActive(tx, 'rt-f3', 'x', new Date());
      // a token in a different family is untouched.
      await repo.createRefreshToken(tx, tokenData(u.id, randomUUID(), 'rt-other'));

      expect(await repo.revokeFamily(tx, fam, 'reuse', new Date())).toBe(2);
      expect((await repo.findByTokenHash(tx, 'rt-other'))!.revokedAt).toBeNull();
    });
  });

  it('revokeAllForUser revokes every live token for the user', async () => {
    await withRollback(async (tx) => {
      const u = await seedUser(asDb(tx));
      await repo.createRefreshToken(tx, tokenData(u.id, randomUUID(), 'rt-u1'));
      await repo.createRefreshToken(tx, tokenData(u.id, randomUUID(), 'rt-u2'));
      expect(await repo.revokeAllForUser(tx, u.id, 'kill', new Date())).toBe(2);
      expect(await repo.revokeAllForUser(tx, u.id, 'kill', new Date())).toBe(0);
    });
  });
});
