// SYN-007 — `opsDeadDueToParent` metric.
//
// Asserts the repository counts `op_dead_due_to_parent` events in a trailing
// window and the service surfaces it as `opsDeadDueToParent` for the health
// panel (/admin/health/sync, wired in F7/TELE-003).
import { describe, expect, it, vi } from 'vitest';
import type { PrismaClient } from '@prisma/client';
import type { RequestContext } from '../http/context';
import {
  EVENT_OP_DEAD_DUE_TO_PARENT,
  countOpsDeadDueToParent,
  recordOpDeadDueToParent,
} from '../repositories/sync-telemetry.repository';
import { getSyncHealthMetrics } from './telemetry.service';

describe('sync-telemetry repository', () => {
  it('counts op_dead_due_to_parent events after `since`', async () => {
    const count = vi.fn().mockResolvedValue(3);
    const prisma = { sync_telemetry_event: { count } } as unknown as PrismaClient;
    const since = new Date('2026-06-01T00:00:00Z');

    const result = await countOpsDeadDueToParent(prisma, since);
    expect(result).toBe(3);
    expect(count).toHaveBeenCalledWith({
      where: { event: EVENT_OP_DEAD_DUE_TO_PARENT, occurredAt: { gt: since } },
    });
  });

  it('records an op_dead_due_to_parent event with the entity context', async () => {
    const create = vi.fn().mockResolvedValue({});
    const tx = { sync_telemetry_event: { create } } as unknown as PrismaClient;

    await recordOpDeadDueToParent(tx, {
      userId: 'u1',
      deviceId: 'd1',
      entityType: 'formResponse',
      entityId: 'fr-1',
    });
    expect(create).toHaveBeenCalledWith({
      data: {
        userId: 'u1',
        deviceId: 'd1',
        event: EVENT_OP_DEAD_DUE_TO_PARENT,
        entityType: 'formResponse',
        valueStr: 'fr-1',
      },
    });
  });
});

describe('getSyncHealthMetrics (SYN-007)', () => {
  it('returns opsDeadDueToParent from the 24h window', async () => {
    const count = vi.fn().mockResolvedValue(1);
    const prisma = { sync_telemetry_event: { count } } as unknown as PrismaClient;
    const ctx = { prisma } as unknown as RequestContext;

    const metrics = await getSyncHealthMetrics(ctx);
    expect(metrics.opsDeadDueToParent).toBe(1);
    // 24h window by default.
    const arg = count.mock.calls[0]?.[0] as { where: { occurredAt: { gt: Date } } };
    const since = arg.where.occurredAt.gt;
    const ageMs = Date.now() - since.getTime();
    expect(ageMs).toBeGreaterThan(23 * 60 * 60 * 1000);
    expect(ageMs).toBeLessThan(25 * 60 * 60 * 1000);
  });

  it('honours a custom window', async () => {
    const count = vi.fn().mockResolvedValue(0);
    const prisma = { sync_telemetry_event: { count } } as unknown as PrismaClient;
    const ctx = { prisma } as unknown as RequestContext;

    await getSyncHealthMetrics(ctx, 60_000);
    const arg = count.mock.calls[0]?.[0] as { where: { occurredAt: { gt: Date } } };
    const since = arg.where.occurredAt.gt;
    const ageMs = Date.now() - since.getTime();
    expect(ageMs).toBeGreaterThanOrEqual(59_000);
    expect(ageMs).toBeLessThan(61_000);
  });
});
