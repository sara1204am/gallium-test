// TELE-003 — /admin/health/sync aggregation.
//
// `pnpm --filter @ga10/web test admin-health` matches this file. Covers the AC:
// a sync_op_dead event in the last 24h yields deadOps >= 1, and (with a conflict
// for the same entity) that entity type appears in topConflicts.
import { describe, expect, it, vi } from 'vitest';
import type { PrismaClient } from '@prisma/client';
import type { SyncHealthEventRow } from '../repositories/sync-telemetry.repository';
import type { RequestContext } from '../http/context';
import { aggregateSyncHealth, getSyncHealthPanel } from './telemetry.service';

function ev(
  event: string,
  entityType: string | null,
  valueStr: string | null = null,
  at = '2026-06-04T12:00:00Z',
): SyncHealthEventRow {
  return { event, entityType, valueStr, occurredAt: new Date(at) };
}

describe('aggregateSyncHealth (TELE-003)', () => {
  it('counts dead ops and surfaces the entity in topConflicts', () => {
    const events: SyncHealthEventRow[] = [
      ev('sync_op_applied', 'formResponse'),
      ev('sync_op_applied', 'formResponse'),
      ev('sync_op_conflict', 'formResponse'),
      ev('sync_op_dead', 'formResponse'),
      ev('sync_op_dropped', 'beneficiary'),
    ];

    const panel = aggregateSyncHealth(events, 0);

    expect(panel.deadOps).toBe(1);
    expect(panel.last24h.formResponse).toEqual({ applied: 2, conflict: 1, dead: 1, dropped: 0 });
    expect(panel.last24h.beneficiary).toEqual({ applied: 0, conflict: 0, dead: 0, dropped: 1 });
    expect(panel.topConflicts).toEqual([{ entityType: 'formResponse', count: 1 }]);
  });

  it('parses connectivity transitions and ranks topConflicts by count', () => {
    const events: SyncHealthEventRow[] = [
      ev('sync_op_conflict', 'beneficiary'),
      ev('sync_op_conflict', 'beneficiary'),
      ev('sync_op_conflict', 'dms'),
      ev('connectivity_transition', null, 'online->offline', '2026-06-04T10:00:00Z'),
    ];

    const panel = aggregateSyncHealth(events, 3);

    expect(panel.opsDeadDueToParent).toBe(3);
    expect(panel.topConflicts[0]).toEqual({ entityType: 'beneficiary', count: 2 });
    expect(panel.topConflicts[1]).toEqual({ entityType: 'dms', count: 1 });
    expect(panel.transitions).toEqual([
      { at: '2026-06-04T10:00:00.000Z', from: 'online', to: 'offline' },
    ]);
  });

  it('buckets events without an entityType under "unknown"', () => {
    const panel = aggregateSyncHealth([ev('sync_op_dead', null)], 0);
    expect(panel.deadOps).toBe(1);
    expect(panel.last24h.unknown?.dead).toBe(1);
  });
});

describe('getSyncHealthPanel (TELE-003)', () => {
  it('combines the raw aggregation with the parent-drop metric', async () => {
    const findMany = vi
      .fn()
      .mockResolvedValue([ev('sync_op_dead', 'formResponse'), ev('sync_op_conflict', 'formResponse')]);
    const count = vi.fn().mockResolvedValue(2);
    const prisma = {
      sync_telemetry_event: { findMany, count },
    } as unknown as PrismaClient;
    const ctx = { prisma } as unknown as RequestContext;

    const panel = await getSyncHealthPanel(ctx);

    expect(panel.deadOps).toBe(1);
    expect(panel.opsDeadDueToParent).toBe(2);
    expect(panel.topConflicts).toEqual([{ entityType: 'formResponse', count: 1 }]);
  });
});
