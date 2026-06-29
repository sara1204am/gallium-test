// Coverage companion to sync.service.test.ts + five-critical-entities.test.ts.
// Targets the applyOp branches those leave uncovered (idempotency replay,
// author mismatch, beneficiary create/update/delete success + conflict paths)
// and the two read-side services (pullBeneficiariesService, listConflictsService).
//
// The sync repository is mocked at the boundary so each applyOp branch is
// reachable without a DB; the beneficiary tx model is a hand-rolled fake.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as syncRepo from '../repositories/sync.repository';
import * as telemetry from '../repositories/sync-telemetry.repository';
import type { RequestContext } from '../http/context';
import type { ApplyDeps, SyncOp } from './sync-apply-types';

vi.mock('../repositories/sync.repository', () => ({
  findApplied: vi.fn(),
  findSnapshotAtVersion: vi.fn(),
  pruneVersions: vi.fn(),
  recordConflict: vi.fn(),
  recordOp: vi.fn(),
  recordVersion: vi.fn(),
  listConflictsForAuthor: vi.fn(),
  pullBeneficiaries: vi.fn(),
}));
vi.mock('../repositories/sync-telemetry.repository', () => ({ recordOpDeadDueToParent: vi.fn() }));

import { applyOp, pullBeneficiariesService, listConflictsService } from './sync.service';
import { ConflictError, ForbiddenError, NotFoundError } from '../http/errors';

const deps: ApplyDeps = { authorId: 'u1', roles: [], officeIds: ['*'] };

function benOp(overrides: Partial<SyncOp> = {}): SyncOp {
  return {
    opId: 'op-ben00001',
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

/** Build a ctx whose $transaction passes the given beneficiary tx model. */
function makeCtx(beneficiary: Record<string, unknown>) {
  const tx = { beneficiary };
  const prisma = {
    $transaction: vi.fn(async (fn: (t: typeof tx) => unknown) => fn(tx)),
  };
  return { ctx: { prisma } as unknown as RequestContext, tx };
}

beforeEach(() => {
  for (const fn of Object.values(syncRepo)) {
    if (typeof fn === 'function') vi.mocked(fn as ReturnType<typeof vi.fn>).mockReset();
  }
  vi.mocked(telemetry.recordOpDeadDueToParent).mockReset();
  vi.mocked(syncRepo.recordOp).mockResolvedValue(undefined as never);
  vi.mocked(syncRepo.recordVersion).mockResolvedValue(undefined as never);
  vi.mocked(syncRepo.recordConflict).mockResolvedValue({ id: 'c1' } as never);
  vi.mocked(syncRepo.pruneVersions).mockResolvedValue(undefined as never);
});

// ─── Idempotency replay ───────────────────────────────────────────────────────

describe('applyOp — idempotency replay (prior op log)', () => {
  it('returns the prior applied outcome without re-running', async () => {
    vi.mocked(syncRepo.findApplied).mockResolvedValue({
      result: 'applied',
      resultVersion: 7,
      entityId: 'ben-1',
    } as never);
    const { ctx } = makeCtx({});
    const outcome = await applyOp(ctx, deps, benOp());
    expect(outcome).toEqual({ opId: 'op-ben00001', result: 'applied', version: 7, entityId: 'ben-1' });
  });

  it('returns the prior conflict shape (empty conflicts) on replay', async () => {
    vi.mocked(syncRepo.findApplied).mockResolvedValue({ result: 'conflict', entityId: 'ben-1' } as never);
    const { ctx } = makeCtx({});
    const outcome = await applyOp(ctx, deps, benOp());
    expect(outcome).toMatchObject({ result: 'conflict', conflicts: [], entityId: 'ben-1' });
  });

  it('returns already_dropped on replay of a dropped op', async () => {
    vi.mocked(syncRepo.findApplied).mockResolvedValue({ result: 'dropped', entityId: 'ben-1' } as never);
    const { ctx } = makeCtx({});
    const outcome = await applyOp(ctx, deps, benOp());
    expect(outcome).toMatchObject({ result: 'dropped', reason: 'already_dropped' });
  });
});

describe('applyOp — author pinning', () => {
  it('throws ForbiddenError (sync_author_mismatch) when op.authorId != deps.authorId', async () => {
    vi.mocked(syncRepo.findApplied).mockResolvedValue(null);
    const { ctx } = makeCtx({});
    await expect(applyOp(ctx, deps, benOp({ authorId: 'someone-else' }))).rejects.toMatchObject({
      constructor: ForbiddenError,
      code: 'sync_author_mismatch',
    });
  });
});

// ─── beneficiary create ───────────────────────────────────────────────────────

describe('applyOp — beneficiary create', () => {
  beforeEach(() => vi.mocked(syncRepo.findApplied).mockResolvedValue(null));

  it('drops office_scope when the caller cannot write the target office', async () => {
    const scopedDeps: ApplyDeps = { authorId: 'u1', roles: [], officeIds: ['o1'] };
    const { ctx } = makeCtx({ findUnique: vi.fn(), create: vi.fn() });
    const outcome = await applyOp(ctx, scopedDeps, benOp({
      kind: 'create',
      entityId: 'ben-new',
      fields: { firstName: 'Ana', officeId: 'o2' }, // not in scope
    }));
    expect(outcome).toMatchObject({ result: 'dropped', reason: 'office_scope' });
  });

  it('conflicts when the PK already exists (existing record wins)', async () => {
    const existing = { id: 'ben-1', version: 4, firstName: 'Old' };
    const { ctx } = makeCtx({
      findUnique: vi.fn().mockResolvedValue(existing),
      create: vi.fn(),
    });
    const outcome = await applyOp(ctx, deps, benOp({
      kind: 'create',
      fields: { firstName: 'Ana' },
    }));
    expect(outcome).toMatchObject({ result: 'conflict', entityId: 'ben-1' });
    expect(syncRepo.recordConflict).toHaveBeenCalled();
  });

  it('creates a new beneficiary (version 1) when no PK collision', async () => {
    const created = { id: 'ben-new', version: 1, firstName: 'Ana' };
    const { ctx } = makeCtx({
      findUnique: vi.fn().mockResolvedValue(null),
      create: vi.fn().mockResolvedValue(created),
    });
    const outcome = await applyOp(ctx, deps, benOp({
      kind: 'create',
      entityId: 'ben-new',
      fields: { firstName: 'Ana', birthDate: '2000-01-01' },
    }));
    expect(outcome).toMatchObject({ result: 'applied', version: 1, entityId: 'ben-new' });
    expect(syncRepo.recordVersion).toHaveBeenCalled();
  });
});

// ─── beneficiary update ───────────────────────────────────────────────────────

describe('applyOp — beneficiary update', () => {
  beforeEach(() => vi.mocked(syncRepo.findApplied).mockResolvedValue(null));

  it('throws NotFoundError when the row is missing', async () => {
    const { ctx } = makeCtx({ findUnique: vi.fn().mockResolvedValue(null) });
    await expect(applyOp(ctx, deps, benOp())).rejects.toMatchObject({ code: 'entity_not_found' });
  });

  it('throws NotFoundError when the row is soft-deleted', async () => {
    const { ctx } = makeCtx({ findUnique: vi.fn().mockResolvedValue({ id: 'ben-1', softDelete: true, version: 1 }) });
    await expect(applyOp(ctx, deps, benOp())).rejects.toBeInstanceOf(NotFoundError);
  });

  it('throws ForbiddenError when the caller is out of office scope', async () => {
    const scopedDeps: ApplyDeps = { authorId: 'u1', roles: [], officeIds: ['o1'] };
    const { ctx } = makeCtx({
      findUnique: vi.fn().mockResolvedValue({ id: 'ben-1', softDelete: false, version: 1, officeId: 'o2' }),
    });
    await expect(applyOp(ctx, scopedDeps, benOp())).rejects.toMatchObject({ code: 'entity_scope_denied' });
  });

  it('fast-path applies the update when baseVersion == current.version', async () => {
    const updated = { id: 'ben-1', version: 2, firstName: 'Ana' };
    const { ctx } = makeCtx({
      findUnique: vi.fn().mockResolvedValue({ id: 'ben-1', softDelete: false, version: 1, officeId: 'o1' }),
      update: vi.fn().mockResolvedValue(updated),
    });
    const outcome = await applyOp(ctx, deps, benOp({ baseVersion: 1, fields: { firstName: 'Ana' } }));
    expect(outcome).toMatchObject({ result: 'applied', version: 2 });
    expect(syncRepo.pruneVersions).toHaveBeenCalled();
  });

  it('throws ConflictError (context lost) when baseVersion is null on a skew', async () => {
    const { ctx } = makeCtx({
      findUnique: vi.fn().mockResolvedValue({ id: 'ben-1', softDelete: false, version: 5, officeId: 'o1' }),
    });
    await expect(applyOp(ctx, deps, benOp({ baseVersion: null }))).rejects.toMatchObject({
      constructor: ConflictError,
      code: 'sync_context_lost',
    });
  });

  it('throws ConflictError when the base snapshot is no longer retained', async () => {
    const { ctx } = makeCtx({
      findUnique: vi.fn().mockResolvedValue({ id: 'ben-1', softDelete: false, version: 3, officeId: 'o1' }),
    });
    vi.mocked(syncRepo.findSnapshotAtVersion).mockResolvedValue(null);
    await expect(applyOp(ctx, deps, benOp({ baseVersion: 1 }))).rejects.toMatchObject({
      code: 'sync_context_lost',
    });
  });

  it('slow-path: surfaces a true conflict via three-way merge', async () => {
    const current = { id: 'ben-1', softDelete: false, version: 3, officeId: 'o1', firstName: 'Server' };
    const { ctx } = makeCtx({
      findUnique: vi.fn().mockResolvedValue(current),
      update: vi.fn(),
    });
    vi.mocked(syncRepo.findSnapshotAtVersion).mockResolvedValue({
      snapshot: { firstName: 'Base' },
    } as never);
    const outcome = await applyOp(ctx, deps, benOp({ baseVersion: 1, fields: { firstName: 'Client' } }));
    expect(outcome).toMatchObject({ result: 'conflict' });
    expect(syncRepo.recordConflict).toHaveBeenCalled();
  });

  it('slow-path: drops no_op_after_merge when nothing survives the merge', async () => {
    // base==current for the field, proposed==base → field dropped, accept empty.
    const current = { id: 'ben-1', softDelete: false, version: 3, officeId: 'o1', firstName: 'Same' };
    const { ctx } = makeCtx({
      findUnique: vi.fn().mockResolvedValue(current),
      update: vi.fn(),
    });
    vi.mocked(syncRepo.findSnapshotAtVersion).mockResolvedValue({
      snapshot: { firstName: 'Same' },
    } as never);
    const outcome = await applyOp(ctx, deps, benOp({ baseVersion: 1, fields: { firstName: 'Same' } }));
    expect(outcome).toMatchObject({ result: 'dropped', reason: 'no_op_after_merge' });
  });

  it('slow-path: applies the accepted merge fields', async () => {
    const current = { id: 'ben-1', softDelete: false, version: 3, officeId: 'o1', firstName: 'Base', lastName: 'X' };
    const updated = { id: 'ben-1', version: 4 };
    const { ctx } = makeCtx({
      findUnique: vi.fn().mockResolvedValue(current),
      update: vi.fn().mockResolvedValue(updated),
    });
    // base.firstName == current.firstName, proposed differs → accept.
    vi.mocked(syncRepo.findSnapshotAtVersion).mockResolvedValue({
      snapshot: { firstName: 'Base', lastName: 'X' },
    } as never);
    const outcome = await applyOp(ctx, deps, benOp({ baseVersion: 1, fields: { firstName: 'New' } }));
    expect(outcome).toMatchObject({ result: 'applied', version: 4 });
  });
});

// ─── beneficiary delete ───────────────────────────────────────────────────────

describe('applyOp — beneficiary delete', () => {
  beforeEach(() => vi.mocked(syncRepo.findApplied).mockResolvedValue(null));

  it('drops not_found when the row is missing', async () => {
    const { ctx } = makeCtx({ findUnique: vi.fn().mockResolvedValue(null) });
    const outcome = await applyOp(ctx, deps, benOp({ kind: 'delete', fields: {} }));
    expect(outcome).toMatchObject({ result: 'dropped', reason: 'not_found' });
  });

  it('throws ForbiddenError when out of office scope', async () => {
    const scopedDeps: ApplyDeps = { authorId: 'u1', roles: [], officeIds: ['o1'] };
    const { ctx } = makeCtx({
      findUnique: vi.fn().mockResolvedValue({ id: 'ben-1', version: 1, officeId: 'o2' }),
    });
    await expect(applyOp(ctx, scopedDeps, benOp({ kind: 'delete', fields: {} }))).rejects.toMatchObject({
      code: 'entity_scope_denied',
    });
  });

  it('conflicts when the deleter saw a stale version', async () => {
    const { ctx } = makeCtx({
      findUnique: vi.fn().mockResolvedValue({ id: 'ben-1', version: 5, officeId: 'o1' }),
    });
    const outcome = await applyOp(ctx, deps, benOp({ kind: 'delete', fields: {}, baseVersion: 2 }));
    expect(outcome).toMatchObject({ result: 'conflict' });
  });

  it('soft-deletes (sets softDelete) when version matches', async () => {
    const current = { id: 'ben-1', version: 3, officeId: 'o1' };
    const update = vi.fn().mockResolvedValue({ id: 'ben-1', version: 4 });
    const { ctx } = makeCtx({ findUnique: vi.fn().mockResolvedValue(current), update });
    const outcome = await applyOp(ctx, deps, benOp({ kind: 'delete', fields: {}, baseVersion: 3 }));
    expect(outcome).toMatchObject({ result: 'applied', version: 4 });
    const updateArg = update.mock.calls[0]?.[0] as { data: { softDelete: boolean } };
    expect(updateArg.data.softDelete).toBe(true);
  });

  it('soft-deletes when baseVersion is null (unconditional delete)', async () => {
    const update = vi.fn().mockResolvedValue({ id: 'ben-1', version: 4 });
    const { ctx } = makeCtx({
      findUnique: vi.fn().mockResolvedValue({ id: 'ben-1', version: 3, officeId: 'o1' }),
      update,
    });
    const outcome = await applyOp(ctx, deps, benOp({ kind: 'delete', fields: {}, baseVersion: null }));
    expect(outcome).toMatchObject({ result: 'applied' });
  });
});

// ─── read-side services ───────────────────────────────────────────────────────

describe('pullBeneficiariesService', () => {
  it('delegates to the repository pullBeneficiaries', async () => {
    const page = { items: [], cursor: null, hasMore: false };
    vi.mocked(syncRepo.pullBeneficiaries).mockResolvedValue(page as never);
    const prisma = {} as never;
    const ctx = { prisma } as unknown as RequestContext;
    const opts = { officeIds: ['o1'], since: null, limit: 50 };
    const result = await pullBeneficiariesService(ctx, opts);
    expect(result).toBe(page);
    expect(syncRepo.pullBeneficiaries).toHaveBeenCalledWith(prisma, opts);
  });
});

describe('listConflictsService', () => {
  it('delegates to listConflictsForAuthor', async () => {
    vi.mocked(syncRepo.listConflictsForAuthor).mockResolvedValue([{ id: 'c1' }] as never);
    const prisma = {} as never;
    const ctx = { prisma } as unknown as RequestContext;
    const result = await listConflictsService(ctx, 'u1');
    expect(result).toHaveLength(1);
    expect(syncRepo.listConflictsForAuthor).toHaveBeenCalledWith(prisma, 'u1');
  });
});
