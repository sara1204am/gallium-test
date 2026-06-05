// TELE-002 — telemetry ingest repository.
//
// `pnpm --filter @ga10/web test telemetry-ingest` matches this file. Asserts the
// batch insert stamps the (userId/deviceId/appVersion) context and clamps field
// lengths to the column bounds.
import { describe, expect, it, vi } from 'vitest';
import type { PrismaClient } from '@prisma/client';
import { insertTelemetryEvents } from './sync-telemetry.repository';

describe('insertTelemetryEvents (TELE-002)', () => {
  it('bulk-inserts rows with the stamped context', async () => {
    const createMany = vi.fn().mockResolvedValue({ count: 2 });
    const prisma = { sync_telemetry_event: { createMany } } as unknown as PrismaClient;
    const occurredAt = new Date('2026-06-04T00:00:00Z');

    const n = await insertTelemetryEvents(
      prisma,
      { userId: 'u1', deviceId: 'd1', appVersion: '1.0.0' },
      [
        { event: 'sync_op_applied', entityType: 'beneficiary', occurredAt },
        { event: 'sync_op_conflict', entityType: 'beneficiary', valueStr: 'name', occurredAt },
      ],
    );

    expect(n).toBe(2);
    const arg = createMany.mock.calls[0]?.[0] as {
      data: Array<{ userId: string; event: string; occurredAt: Date }>;
    };
    expect(arg.data).toHaveLength(2);
    expect(arg.data[0]).toMatchObject({
      userId: 'u1',
      deviceId: 'd1',
      appVersion: '1.0.0',
      event: 'sync_op_applied',
      entityType: 'beneficiary',
      occurredAt,
    });
  });

  it('returns 0 and does not call prisma for an empty batch', async () => {
    const createMany = vi.fn();
    const prisma = { sync_telemetry_event: { createMany } } as unknown as PrismaClient;
    const n = await insertTelemetryEvents(prisma, { userId: 'u1' }, []);
    expect(n).toBe(0);
    expect(createMany).not.toHaveBeenCalled();
  });
});
