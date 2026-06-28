import { describe, it, expect } from 'vitest';
import type { PrismaClient, Prisma } from '@prisma/client';
import { describeIntegration, withRollback } from '@/test/integration';
import * as repo from './sync-telemetry.repository';

// Read fns are typed `PrismaClient`; writers already accept a TransactionClient.
// Runtime-compatible → cast once per test. No FK parents (userId/deviceId are
// free-form nullable strings). Rollback isolates each test.
const asDb = (tx: Prisma.TransactionClient) => tx as unknown as PrismaClient;

describeIntegration('sync-telemetry.repository (integration)', () => {
  it('recordOpDeadDueToParent → countOpsDeadDueToParent counts events after `since`', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      const before = new Date(Date.now() - 60_000);

      await repo.recordOpDeadDueToParent(tx, {
        userId: 'tel-u1',
        deviceId: 'tel-d1',
        entityType: 'beneficiary',
        entityId: 'tel-orphan-1',
      });
      await repo.recordOpDeadDueToParent(tx, {
        entityType: 'note',
        entityId: 'tel-orphan-2',
      });

      expect(await repo.countOpsDeadDueToParent(db, before)).toBe(2);
      // `since` in the future → no rows (strict gt).
      expect(await repo.countOpsDeadDueToParent(db, new Date(Date.now() + 60_000))).toBe(0);

      // The orphan entityId is preserved in valueStr for traceability.
      const events = await repo.findEventsSince(db, before);
      expect(events.find((e) => e.valueStr === 'tel-orphan-1')).toMatchObject({
        event: repo.EVENT_OP_DEAD_DUE_TO_PARENT,
        entityType: 'beneficiary',
      });
    });
  });

  it('insertTelemetryEvents bulk-inserts with stamped context, returns count, truncates fields', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      const before = new Date(Date.now() - 60_000);

      expect(await repo.insertTelemetryEvents(db, {}, [])).toBe(0); // empty batch short-circuits

      const longEvent = 'e'.repeat(80); // > VarChar(50) → truncated to 50
      const count = await repo.insertTelemetryEvents(
        db,
        { userId: 'tel-ctx-u', deviceId: 'tel-ctx-d', appVersion: '1.2.3' },
        [
          { event: 'sync_push', entityType: 'beneficiary', latencyMs: 42, occurredAt: new Date() },
          { event: longEvent, occurredAt: new Date() },
        ],
      );
      expect(count).toBe(2);

      const events = await repo.findEventsSince(db, before);
      const push = events.find((e) => e.event === 'sync_push');
      expect(push).toMatchObject({ entityType: 'beneficiary' });
      // event name truncated to the 50-char column limit.
      expect(events.some((e) => e.event === 'e'.repeat(50))).toBe(true);
    });
  });

  it('findEventsSince honours the `take` cap and `since` lower bound (gte)', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      const since = new Date(Date.now() - 60_000);
      await repo.insertTelemetryEvents(db, {}, [
        { event: 'a', occurredAt: new Date() },
        { event: 'b', occurredAt: new Date() },
        { event: 'c', occurredAt: new Date() },
      ]);
      // `take` caps the projection.
      expect(await repo.findEventsSince(db, since, 2)).toHaveLength(2);
      // Old events below `since` are excluded.
      expect(await repo.findEventsSince(db, new Date(Date.now() + 60_000))).toHaveLength(0);
    });
  });
});
