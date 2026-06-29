import { it, expect } from 'vitest';
import type { PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { describeIntegration, withRollback } from '@/test/integration';
import * as repo from './recovery.repository';

// All fns type their arg as PrismaClient but are single-statement queries (no own
// $transaction), so the cast tx runs every one inside the rolled-back tx.
// Prefix: `rc-`.

const asDb = (tx: unknown) => tx as unknown as PrismaClient;
const future = () => new Date(Date.now() + 60 * 60 * 1000);
const past = () => new Date(Date.now() - 60 * 60 * 1000);

async function seedUser(tx: PrismaClient) {
  const tag = randomUUID().slice(0, 8);
  return tx.user.create({
    data: { email: `rc-${tag}@x.io`, username: `rc-${tag}`, firstName: 'Rc', lastName: 'U', status: 'active', softDelete: false, updatedAt: Date.now() },
  });
}

describeIntegration('recovery.repository (integration)', () => {
  it('createRequest → findActiveByTokenHash; markConsumed hides it', async () => {
    await withRollback(async (tx) => {
      const u = await seedUser(asDb(tx));
      await repo.createRequest(asDb(tx), { userId: u.id, tokenHash: 'rc-h1', expiresAt: future(), ipAddress: '1.2.3.4', userAgent: 'ua' });

      const found = await repo.findActiveByTokenHash(asDb(tx), 'rc-h1');
      expect(found).toMatchObject({ userId: u.id, consumedAt: null });
      expect(await repo.findActiveByTokenHash(asDb(tx), 'rc-missing')).toBeNull();

      await repo.markConsumed(asDb(tx), found!.id);
      expect(await repo.findActiveByTokenHash(asDb(tx), 'rc-h1')).toBeNull(); // consumed → inactive
    });
  });

  it('tryMarkConsumed is a single-winner race guard', async () => {
    await withRollback(async (tx) => {
      const u = await seedUser(asDb(tx));
      await repo.createRequest(asDb(tx), { userId: u.id, tokenHash: 'rc-h2', expiresAt: future() });
      const row = await repo.findActiveByTokenHash(asDb(tx), 'rc-h2');
      expect(await repo.tryMarkConsumed(asDb(tx), row!.id)).toBe(true); // first wins
      expect(await repo.tryMarkConsumed(asDb(tx), row!.id)).toBe(false); // already consumed
    });
  });

  it('countRecentRequests counts only unconsumed, unexpired rows', async () => {
    await withRollback(async (tx) => {
      const u = await seedUser(asDb(tx));
      await repo.createRequest(asDb(tx), { userId: u.id, tokenHash: 'rc-live', expiresAt: future() });
      // consumed → not counted.
      await repo.createRequest(asDb(tx), { userId: u.id, tokenHash: 'rc-done', expiresAt: future() });
      const done = await repo.findActiveByTokenHash(asDb(tx), 'rc-done');
      await repo.markConsumed(asDb(tx), done!.id);
      // expired → not counted.
      await repo.createRequest(asDb(tx), { userId: u.id, tokenHash: 'rc-exp', expiresAt: past() });

      expect(await repo.countRecentRequests(asDb(tx), u.id)).toBe(1);
    });
  });

  it('setRecoveryCodes + consumeRecoveryCodeAtIndex persist the hash array on user', async () => {
    await withRollback(async (tx) => {
      const u = await seedUser(asDb(tx));
      await repo.setRecoveryCodes(asDb(tx), u.id, ['a', 'b', 'c']);
      let row = await tx.user.findUnique({ where: { id: u.id }, select: { passkeyRecoveryCodesHash: true, passkeyRecoveryGeneratedAt: true } });
      expect(row!.passkeyRecoveryCodesHash).toEqual(['a', 'b', 'c']);
      expect(row!.passkeyRecoveryGeneratedAt).not.toBeNull();

      // Consume index 1 → caller passes the remaining set.
      await repo.consumeRecoveryCodeAtIndex(asDb(tx), u.id, ['a', 'c']);
      row = await tx.user.findUnique({ where: { id: u.id }, select: { passkeyRecoveryCodesHash: true, passkeyRecoveryGeneratedAt: true } });
      expect(row!.passkeyRecoveryCodesHash).toEqual(['a', 'c']);
    });
  });
});
