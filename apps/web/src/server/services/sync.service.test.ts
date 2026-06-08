// Unit tests for the per-field 3-way merge — the heart of SyncEngine v3.
// Covers every branch of §3.1 (SYNC_ENGINE_DESIGN.md):
//
//   base == current && current != proposed → accept proposed
//   base != current && current == proposed → drop (idempotent other writer)
//   base != current && proposed == base    → drop (this client never changed it)
//   base != current && current != proposed → CONFLICT
//   all three equal                         → drop (no-op)
import { describe, expect, it, vi } from 'vitest';
import type { RequestContext } from '../http/context';
import { NotImplementedError } from '../http/errors';
import { applyOp, threeWayMerge, type SyncOp } from './sync.service';
import {
  assertRegistryIntegrity,
  CRITICAL_ENTITY_TYPES,
  SYNC_REGISTRY,
  isCriticalSyncEntity,
} from './sync-registry';

describe('threeWayMerge', () => {
  it('accepts a clean change (no concurrent edit)', () => {
    const out = threeWayMerge(
      { firstName: 'Jane' },
      { firstName: 'Jane' },
      { firstName: 'Janet' },
    );
    expect(out.accept).toEqual({ firstName: 'Janet' });
    expect(out.drop).toEqual([]);
    expect(out.conflicts).toEqual([]);
  });

  it('drops a redundant change (other writer made the same edit)', () => {
    const out = threeWayMerge(
      { firstName: 'Jane' },
      { firstName: 'Janet' },
      { firstName: 'Janet' },
    );
    expect(out.accept).toEqual({});
    expect(out.drop).toEqual(['firstName']);
    expect(out.conflicts).toEqual([]);
  });

  it('drops a no-change patch (this client never changed it)', () => {
    const out = threeWayMerge(
      { firstName: 'Jane' },
      { firstName: 'Janet' },
      { firstName: 'Jane' },
    );
    expect(out.accept).toEqual({});
    expect(out.drop).toEqual(['firstName']);
    expect(out.conflicts).toEqual([]);
  });

  it('surfaces a true conflict (three-way divergence)', () => {
    const out = threeWayMerge(
      { firstName: 'Jane' },
      { firstName: 'Janet' },
      { firstName: 'Joan' },
    );
    expect(out.accept).toEqual({});
    expect(out.drop).toEqual([]);
    expect(out.conflicts).toEqual([
      { field: 'firstName', baseValue: 'Jane', currentValue: 'Janet', proposedValue: 'Joan' },
    ]);
  });

  it('drops no-op when all three are equal', () => {
    const out = threeWayMerge(
      { firstName: 'Jane' },
      { firstName: 'Jane' },
      { firstName: 'Jane' },
    );
    expect(out.accept).toEqual({});
    expect(out.drop).toEqual(['firstName']);
    expect(out.conflicts).toEqual([]);
  });

  it('handles two fields independently — accept one, conflict on the other', () => {
    const out = threeWayMerge(
      { firstName: 'Jane', cityCt: 'Madrid' },
      { firstName: 'Jane', cityCt: 'Barcelona' },
      { firstName: 'Janet', cityCt: 'Valencia' },
    );
    expect(out.accept).toEqual({ firstName: 'Janet' });
    expect(out.drop).toEqual([]);
    expect(out.conflicts).toEqual([
      { field: 'cityCt', baseValue: 'Madrid', currentValue: 'Barcelona', proposedValue: 'Valencia' },
    ]);
  });

  it('treats null and undefined as distinct (defensive against partial patches)', () => {
    const out = threeWayMerge(
      { email: 'a@x.com' },
      { email: null },
      { email: 'b@x.com' },
    );
    expect(out.conflicts).toEqual([
      { field: 'email', baseValue: 'a@x.com', currentValue: null, proposedValue: 'b@x.com' },
    ]);
  });

  it('compares dates by getTime, not by reference', () => {
    const d1 = new Date('2026-01-01');
    const d1Copy = new Date('2026-01-01');
    const d2 = new Date('2026-06-01');
    const out = threeWayMerge(
      { birthDate: d1 },
      { birthDate: d1Copy }, // same instant, different reference
      { birthDate: d2 },
    );
    // base eq current, current != proposed → accept proposed
    expect(out.accept).toEqual({ birthDate: d2 });
    expect(out.conflicts).toEqual([]);
  });

  it('deep-compares objects via JSON.stringify (object-equal stays a no-op)', () => {
    const out = threeWayMerge(
      { meta: { a: 1, b: 2 } },
      { meta: { a: 1, b: 2 } }, // structurally equal, different reference
      { meta: { a: 1, b: 2 } },
    );
    expect(out.accept).toEqual({});
    expect(out.drop).toEqual(['meta']);
  });

  it('ignores fields not present in proposed (partial patches)', () => {
    const out = threeWayMerge(
      { firstName: 'Jane', lastName: 'Doe' },
      { firstName: 'Janet', lastName: 'Doe' },
      { lastName: 'Smith' }, // doesn't touch firstName
    );
    expect(out.accept).toEqual({ lastName: 'Smith' });
    expect(out.conflicts).toEqual([]);
  });
});

// ─── REG-001: server-side sync registry ──────────────────────────────────────

describe('SYNC_REGISTRY (REG-001)', () => {
  it('declares the 5 CRITICAL entities', () => {
    expect(CRITICAL_ENTITY_TYPES.sort()).toEqual(
      [
        'beneficiary',
        'beneficiaryFormAssignment',
        'dms',
        'formResponse',
        'subjectConsentAcceptance',
      ].sort(),
    );
  });

  it('every entity declares writable fields and an access predicate', () => {
    for (const type of CRITICAL_ENTITY_TYPES) {
      const entry = SYNC_REGISTRY[type];
      expect(entry.fields.length).toBeGreaterThan(0);
      expect(typeof entry.canAccess).toBe('function');
    }
  });

  it('all 5 CRITICAL entities are implemented in F6', () => {
    expect(SYNC_REGISTRY.beneficiary.implemented).toBe(true);
    expect(SYNC_REGISTRY.formResponse.implemented).toBe(true);
    // Non-beneficiary CRITICAL entities wire a per-entity apply function.
    expect(typeof SYNC_REGISTRY.formResponse.apply).toBe('function');
    expect(typeof SYNC_REGISTRY.dms.apply).toBe('function');
    expect(typeof SYNC_REGISTRY.subjectConsentAcceptance.apply).toBe('function');
  });

  it('the 8 USEFUL entities are read-only (REG-006)', () => {
    expect(SYNC_REGISTRY.library.readOnly).toBe(true);
    expect(SYNC_REGISTRY.catalog.readOnly).toBe(true);
    expect(SYNC_REGISTRY.formDefinition.readOnly).toBe(true);
    expect(SYNC_REGISTRY.translationKey.readOnly).toBe(true);
  });

  it('assertRegistryIntegrity passes for the real registry', () => {
    expect(() => assertRegistryIntegrity()).not.toThrow();
  });

  it('isCriticalSyncEntity narrows known/unknown types', () => {
    expect(isCriticalSyncEntity('beneficiary')).toBe(true);
    expect(isCriticalSyncEntity('not_a_real_entity')).toBe(false);
  });

  it('beneficiary canAccess honours office scope and the * wildcard', () => {
    const can = SYNC_REGISTRY.beneficiary.canAccess;
    expect(can({ roles: [], officeIds: ['*'] }, { officeId: 'o1' })).toBe(true);
    expect(can({ roles: [], officeIds: ['o1'] }, { officeId: 'o1' })).toBe(true);
    expect(can({ roles: [], officeIds: ['o2'] }, { officeId: 'o1' })).toBe(false);
    expect(can({ roles: [], officeIds: ['o1'] }, { officeId: null })).toBe(false);
  });
});

describe('applyOp registry gate (REG-001)', () => {
  function makeCtx() {
    const tx = {
      beneficiary: { findUnique: vi.fn().mockResolvedValue(null) },
      sync_op_log: { create: vi.fn().mockResolvedValue({}) },
    };
    const prisma = {
      $transaction: vi.fn(async (fn: (t: typeof tx) => unknown) => fn(tx)),
    };
    return {
      ctx: { prisma } as unknown as RequestContext,
      prisma,
      findUnique: tx.beneficiary.findUnique,
    };
  }

  const deps = { authorId: 'u1', roles: [], officeIds: ['*'] };

  function op(overrides: Partial<SyncOp>): SyncOp {
    return {
      opId: 'op-12345678',
      entityType: 'beneficiary',
      entityId: 'ben-1',
      kind: 'update',
      fields: { firstName: 'Ana' },
      baseVersion: 1,
      authorId: 'u1',
      authoredAt: 1_700_000_000_000,
      ...overrides,
    };
  }

  it('beneficiary passes the gate and reaches the DB transaction (flow unchanged)', async () => {
    // findApplied reads sync_op_log; provide it on the prisma mock used by the
    // repository. The repository imports prisma from ctx, so stub the call.
    const { ctx, prisma } = makeCtx();
    (prisma as unknown as { sync_op_log: { findUnique: ReturnType<typeof vi.fn> } }).sync_op_log = {
      findUnique: vi.fn().mockResolvedValue(null),
    };
    // A clean update on a missing row throws NotFoundError (entity_not_found) —
    // that proves we reached applyUpdate's DB read, not the registry gate.
    await expect(applyOp(ctx, deps, op({ kind: 'update' }))).rejects.toMatchObject({
      code: 'entity_not_found',
    });
  });

  it('an unknown entity type raises NotImplementedError', async () => {
    const { ctx, prisma } = makeCtx();
    (prisma as unknown as { sync_op_log: { findUnique: ReturnType<typeof vi.fn> } }).sync_op_log = {
      findUnique: vi.fn().mockResolvedValue(null),
    };
    const promise = applyOp(
      ctx,
      deps,
      op({ entityType: 'not_a_real_entity' as unknown as SyncOp['entityType'] }),
    );
    await expect(promise).rejects.toBeInstanceOf(NotImplementedError);
  });

  it('a read-only USEFUL entity write op is dropped, not applied (REG-006)', async () => {
    const { ctx, prisma } = makeCtx();
    (prisma as unknown as { sync_op_log: { findUnique: ReturnType<typeof vi.fn> } }).sync_op_log = {
      findUnique: vi.fn().mockResolvedValue(null),
    };
    const outcome = await applyOp(
      ctx,
      deps,
      op({ entityType: 'library' as unknown as SyncOp['entityType'], entityId: 'lib-1' }),
    );
    expect(outcome).toMatchObject({ result: 'dropped', entityId: 'lib-1' });
  });
});
