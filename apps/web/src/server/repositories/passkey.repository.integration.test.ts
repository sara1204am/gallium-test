import { it, expect } from 'vitest';
import type { PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { describeIntegration, withRollback, testPrisma } from '@/test/integration';
import * as repo from './passkey.repository';

// passkey.repository types every arg as PrismaClient. The credential/challenge
// query fns run fine on the cast tx inside withRollback. `storeChallenge` opens
// its OWN $transaction (delete+create), which can't nest in an interactive tx →
// it (and consumeChallenge that pairs with it) run on the real `testPrisma`
// with finally-cleanup. Prefix: `pk-`.

const asDb = (tx: unknown) => tx as unknown as PrismaClient;

async function seedUser(tx: PrismaClient) {
  const tag = randomUUID().slice(0, 8);
  return tx.user.create({
    data: { email: `pk-${tag}@x.io`, username: `pk-${tag}`, firstName: 'Pk', lastName: 'U', status: 'active', softDelete: false, updatedAt: Date.now() },
  });
}

function credInput(userId: string, over: Partial<repo.CreateCredentialInput> = {}): repo.CreateCredentialInput {
  return {
    id: `pk-cred-${randomUUID()}`,
    userId,
    publicKey: new Uint8Array([1, 2, 3, 4]),
    counter: 0,
    transports: ['internal'],
    ...over,
  };
}

describeIntegration('passkey.repository (integration)', () => {
  it('createCredential → findById / listForUser / listWithMetaForUser / countForUser', async () => {
    await withRollback(async (tx) => {
      const u = await seedUser(asDb(tx));
      const input = credInput(u.id, { nickname: 'Phone', credentialDeviceType: 'singleDevice', credentialBackedUp: true });
      await repo.createCredential(asDb(tx), input);

      expect(await repo.countForUser(asDb(tx), u.id)).toBe(1);

      const found = await repo.findById(asDb(tx), input.id);
      expect(found).toMatchObject({ userId: u.id });
      expect(found!.credential.counter).toBe(0);
      expect(found!.credential.transports).toEqual(['internal']);
      expect(await repo.findById(asDb(tx), 'pk-missing')).toBeNull();

      const summaries = await repo.listForUser(asDb(tx), u.id);
      expect(summaries).toEqual([{ id: input.id, transports: ['internal'] }]);

      const meta = await repo.listWithMetaForUser(asDb(tx), u.id);
      expect(meta[0]).toMatchObject({ id: input.id, nickname: 'Phone', credentialBackedUp: true });
    });
  });

  it('updateCounterAndUsage advances monotonically and rejects stale/equal counters', async () => {
    await withRollback(async (tx) => {
      const u = await seedUser(asDb(tx));
      const input = credInput(u.id, { counter: 5 });
      await repo.createCredential(asDb(tx), input);

      expect(await repo.updateCounterAndUsage(asDb(tx), input.id, 6)).toBe(true); // forward
      expect(await repo.updateCounterAndUsage(asDb(tx), input.id, 6)).toBe(false); // equal → replay
      expect(await repo.updateCounterAndUsage(asDb(tx), input.id, 5)).toBe(false); // backward
      expect((await repo.findById(asDb(tx), input.id))!.credential.counter).toBe(6);

      // counter === 0 → spec exemption: always succeeds, just stamps lastUsedAt.
      expect(await repo.updateCounterAndUsage(asDb(tx), input.id, 0)).toBe(true);
    });
  });

  it('deleteByIdForUser is owner-scoped; deleteAllForUser clears the set', async () => {
    await withRollback(async (tx) => {
      const owner = await seedUser(asDb(tx));
      const other = await seedUser(asDb(tx));
      const a = credInput(owner.id);
      const b = credInput(owner.id);
      await repo.createCredential(asDb(tx), a);
      await repo.createCredential(asDb(tx), b);

      expect(await repo.deleteByIdForUser(asDb(tx), other.id, a.id)).toBe(0); // not owned
      expect(await repo.deleteByIdForUser(asDb(tx), owner.id, a.id)).toBe(1);
      expect(await repo.countForUser(asDb(tx), owner.id)).toBe(1);

      expect(await repo.deleteAllForUser(asDb(tx), owner.id)).toBe(1);
      expect(await repo.countForUser(asDb(tx), owner.id)).toBe(0);
    });
  });

  // storeChallenge opens its own $transaction → run on the real client; clean up
  // the user (FK-cascades passkey_challenge rows) in finally.
  it('storeChallenge replaces prior challenge; consumeChallenge returns + deletes, honours TTL', async () => {
    const u = await seedUser(testPrisma);
    try {
      await repo.storeChallenge(testPrisma, u.id, 'register', 'chal-1');
      await repo.storeChallenge(testPrisma, u.id, 'register', 'chal-2'); // replaces chal-1

      // Only the latest survives, and consume returns it then clears the row.
      expect(await repo.consumeChallenge(testPrisma, u.id, 'register')).toBe('chal-2');
      expect(await repo.consumeChallenge(testPrisma, u.id, 'register')).toBeNull(); // consumed

      // Expired challenge: back-date createdAt past the 5-min TTL → returns null.
      await repo.storeChallenge(testPrisma, u.id, 'authenticate', 'old');
      await testPrisma.passkey_challenge.updateMany({
        where: { userId: u.id, type: 'authenticate' },
        data: { createdAt: new Date(Date.now() - 10 * 60 * 1000) },
      });
      expect(await repo.consumeChallenge(testPrisma, u.id, 'authenticate')).toBeNull();
    } finally {
      await testPrisma.user.delete({ where: { id: u.id } });
    }
  });
});
