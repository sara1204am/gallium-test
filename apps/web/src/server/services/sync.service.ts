// SyncEngine v3 service — applies client ops with idempotency + per-field
// 3-way merge.
//
// Per-field merge rules (recap):
//   base == current && current != proposed → accept proposed
//   base != current && current == proposed → accept (idempotent)
//   base != current && proposed == base    → drop silently
//   base != current && current != proposed → TRUE CONFLICT
//
// This module is registry-driven: only entity types declared in SYNC_REGISTRY
// can be synced. Adding a new type means a new entry + its repository hooks.
import type { Prisma } from '@prisma/client';
import type { RequestContext } from '../http/context';
import { ConflictError, ForbiddenError, NotFoundError, NotImplementedError } from '../http/errors';
import {
  type ParentEntityType,
  SYNC_REGISTRY,
  isCriticalSyncEntity,
  isReadOnlySyncEntity,
  isSyncEntity,
} from './sync-registry';
import { recordOpDeadDueToParent } from '../repositories/sync-telemetry.repository';
import {
  findApplied,
  findSnapshotAtVersion,
  pruneVersions,
  recordConflict,
  recordOp,
  recordVersion,
  listConflictsForAuthor,
  findConflictById,
  resolveConflict,
  pullBeneficiaries,
} from '../repositories/sync.repository';

const MAX_VERSION_SKEW = 50;

// The set of entity types this service can apply. Sourced from the server
// registry (REG-001) so adding an entity means adding it there, not here.
// The op/outcome contracts live in `sync-apply-types` (to break the
// registry↔apply-service import cycle); re-exported here for back-compat with
// callers that import them from this module.
export type { SyncEntityType, SyncOp, OpOutcome, ConflictRow } from './sync-apply-types';
import type { ApplyDeps, ConflictRow, OpOutcome, SyncEntityType, SyncOp } from './sync-apply-types';
export { SYNC_REGISTRY };

// ─── Per-field 3-way merge ───────────────────────────────────────────────────

interface MergeOutcome {
  accept: Record<string, unknown>;
  drop: string[];
  conflicts: ConflictRow[];
}

function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a == null || b == null) return a === b;
  if (a instanceof Date && b instanceof Date) return a.getTime() === b.getTime();
  if (typeof a !== typeof b) return false;
  if (typeof a !== 'object') return false;

  const aIsArr = Array.isArray(a);
  if (aIsArr !== Array.isArray(b)) return false;
  if (aIsArr) {
    const aa = a as unknown[];
    const bb = b as unknown[];
    return aa.length === bb.length && aa.every((v, i) => deepEqual(v, bb[i]));
  }

  // Structural object compare — key-order independent, unlike `JSON.stringify`
  // which would flag two equal objects as different (and a no-op as a conflict)
  // purely because the keys were inserted in a different order.
  const ao = a as Record<string, unknown>;
  const bo = b as Record<string, unknown>;
  const aKeys = Object.keys(ao);
  const bKeys = Object.keys(bo);
  return (
    aKeys.length === bKeys.length &&
    aKeys.every(
      (k) => Object.hasOwn(bo, k) && deepEqual(ao[k], bo[k]),
    )
  );
}

/**
 * Three-way merge per field. Returns the set of field updates safe to apply
 * (`accept`), the fields silently dropped because no-op (`drop`), and the
 * fields that need user attention (`conflicts`).
 */
export function threeWayMerge(
  base: Record<string, unknown>,
  current: Record<string, unknown>,
  proposed: Record<string, unknown>,
): MergeOutcome {
  const out: MergeOutcome = { accept: {}, drop: [], conflicts: [] };
  for (const [field, proposedValue] of Object.entries(proposed)) {
    const baseValue = base[field];
    const currentValue = current[field];
    const baseEqCurrent = deepEqual(baseValue, currentValue);
    const currentEqProposed = deepEqual(currentValue, proposedValue);
    const proposedEqBase = deepEqual(proposedValue, baseValue);

    if (baseEqCurrent && !currentEqProposed) {
      out.accept[field] = proposedValue;
    } else if (!baseEqCurrent && currentEqProposed) {
      // Other writer made the same change → idempotent, no DB write needed.
      out.drop.push(field);
    } else if (!baseEqCurrent && proposedEqBase) {
      // This client never changed the field; the other writer's value stands.
      out.drop.push(field);
    } else if (!baseEqCurrent && !currentEqProposed && !proposedEqBase) {
      out.conflicts.push({ field, baseValue, currentValue, proposedValue });
    } else if (baseEqCurrent && currentEqProposed) {
      // baseEqCurrent && currentEqProposed → all three equal → no-op
      out.drop.push(field);
    }
  }
  return out;
}

// ─── Apply ───────────────────────────────────────────────────────────────────

function whitelistFields(
  entityType: SyncEntityType,
  fields: Record<string, unknown>,
): Record<string, unknown> {
  const allowed = new Set(SYNC_REGISTRY[entityType].fields);
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(fields)) {
    if (allowed.has(k)) out[k] = v;
  }
  return out;
}

function rowToSnapshot(row: Record<string, unknown>, entityType: SyncEntityType): Record<string, unknown> {
  const fields = SYNC_REGISTRY[entityType].fields;
  const snap: Record<string, unknown> = {};
  for (const f of fields) snap[f] = row[f] ?? null;
  return snap;
}

/**
 * SYN-006 — true if the cascade parent row is absent or soft-deleted. Only
 * `beneficiary` is a sync parent today; the switch keeps the lookup typed.
 */
async function isParentMissing(
  ctx: RequestContext,
  parentType: ParentEntityType,
  parentId: string,
): Promise<boolean> {
  switch (parentType) {
    case 'beneficiary': {
      const parent = await ctx.prisma.beneficiary.findUnique({
        where: { id: parentId },
        select: { softDelete: true },
      });
      return !parent || parent.softDelete === true;
    }
    default:
      return true;
  }
}

/**
 * SYN-006/007 — persist the dropped op-log row and emit the
 * `op_dead_due_to_parent` telemetry event atomically.
 */
async function recordParentNotFound(
  ctx: RequestContext,
  deps: ApplyDeps,
  op: SyncOp,
): Promise<void> {
  await ctx.prisma.$transaction(async (tx) => {
    await recordOp(tx, {
      opId: op.opId,
      entityType: op.entityType,
      entityId: op.entityId,
      kind: op.kind,
      authorId: deps.authorId,
      deviceId: op.deviceId ?? null,
      result: 'dropped',
    });
    await recordOpDeadDueToParent(tx, {
      userId: deps.authorId,
      deviceId: op.deviceId ?? null,
      entityType: op.entityType,
      entityId: op.entityId,
    });
  });
}

/**
 * Apply one op end-to-end. Wraps the DB writes in a transaction so an op
 * either succeeds completely (entity update + version log + op log) or
 * leaves nothing behind for the next retry to pick up.
 */
export async function applyOp(
  ctx: RequestContext,
  deps: ApplyDeps,
  op: SyncOp,
): Promise<OpOutcome> {
  // 1. Idempotency — replay-safe.
  const prior = await findApplied(ctx.prisma, op.opId);
  if (prior) {
    if (prior.result === 'applied') {
      return {
        opId: op.opId,
        result: 'applied',
        version: prior.resultVersion ?? 0,
        entityId: prior.entityId,
      };
    }
    if (prior.result === 'conflict') {
      // Same op submitted twice that already conflicted — return the same
      // shape so the client doesn't surface a fresh duplicate.
      return { opId: op.opId, result: 'conflict', conflicts: [], entityId: prior.entityId };
    }
    return { opId: op.opId, result: 'dropped', reason: 'already_dropped', entityId: prior.entityId };
  }

  if (op.authorId !== deps.authorId) {
    // The client must not impersonate another author. The route already
    // pins authorId from the JWT before calling us; this is defence in depth.
    throw new ForbiddenError('sync_author_mismatch');
  }

  // Registry gate (REG-001/REG-006). A write op for a USEFUL read-only cache
  // entity (library, catalog, …) is dropped — those are pull-only. Unknown types
  // are rejected with NotImplementedError.
  if (isReadOnlySyncEntity(op.entityType)) {
    return { opId: op.opId, result: 'dropped', reason: 'office_scope', entityId: op.entityId };
  }
  if (!isSyncEntity(op.entityType) || !isCriticalSyncEntity(op.entityType)) {
    throw new NotImplementedError('sync_entity_unknown', {
      message: `Unknown sync entityType '${op.entityType}'`,
    });
  }
  const registryEntry = SYNC_REGISTRY[op.entityType];

  // SYN-006 — cascade dependency check. For child entities (formResponse,
  // beneficiaryFormAssignment, dms, …) a create/update whose parent row is
  // missing or soft-deleted on the server is dropped with `parent_not_found`
  // (the client moves it to syncOpDead). Runs before the `implemented` gate so
  // an orphaned child is dropped cleanly rather than surfacing NotImplemented.
  if (op.kind !== 'delete' && registryEntry.parentEntityType && registryEntry.parentEntityIdField) {
    const parentId = op.fields[registryEntry.parentEntityIdField] as string | undefined;
    if (parentId) {
      const parentMissing = await isParentMissing(ctx, registryEntry.parentEntityType, parentId);
      if (parentMissing) {
        await recordParentNotFound(ctx, deps, op);
        return { opId: op.opId, result: 'dropped', reason: 'parent_not_found', entityId: op.entityId };
      }
    }
  }

  if (!registryEntry.implemented) {
    throw new NotImplementedError('sync_entity_not_implemented', {
      message: `${op.entityType} sync is implemented in ${registryEntry.implementedBy}`,
    });
  }

  // CRITICAL entities other than `beneficiary` delegate to their per-entity
  // apply function (REG-002..REG-005). Field whitelisting happens here so the
  // apply function only sees writable fields; the office gate runs inside the
  // apply function's create/update path via the registry predicate.
  const apply = registryEntry.apply;
  if (apply) {
    const whitelisted: SyncOp = { ...op, fields: whitelistFields(op.entityType, op.fields) };
    return ctx.prisma.$transaction((tx) => apply(ctx, deps, whitelisted, tx));
  }

  // beneficiary — bespoke 3-way merge inline.
  if (op.kind === 'create') return applyCreate(ctx, deps, op);
  if (op.kind === 'update') return applyUpdate(ctx, deps, op);
  return applyDelete(ctx, deps, op);
}

async function applyCreate(
  ctx: RequestContext,
  deps: ApplyDeps,
  op: SyncOp,
): Promise<OpOutcome> {
  const fields = whitelistFields(op.entityType, op.fields);

  return ctx.prisma.$transaction(async (tx) => {
    // Office gate — caller must be able to write to the target office.
    const officeId = (fields.officeId as string | undefined) ?? null;
    if (!SYNC_REGISTRY[op.entityType].canAccess(deps, { officeId })) {
      await recordOp(tx, {
        opId: op.opId,
        entityType: op.entityType,
        entityId: op.entityId,
        kind: 'create',
        authorId: deps.authorId,
        deviceId: op.deviceId ?? null,
        result: 'dropped',
      });
      return { opId: op.opId, result: 'dropped', reason: 'office_scope', entityId: op.entityId } as const;
    }

    // PK collision → existing record wins. Spec: return existing + flag conflict.
    if (op.entityType === 'beneficiary') {
      const existing = await tx.beneficiary.findUnique({ where: { id: op.entityId } });
      if (existing) {
        await recordOp(tx, {
          opId: op.opId,
          entityType: op.entityType,
          entityId: op.entityId,
          kind: 'create',
          authorId: deps.authorId,
          deviceId: op.deviceId ?? null,
          result: 'conflict',
          resultVersion: existing.version,
        });
        const conflicts = Object.keys(fields).map((field) => ({
          field,
          baseValue: null,
          currentValue: existing[field as keyof typeof existing],
          proposedValue: fields[field],
        }));
        for (const c of conflicts) {
          await recordConflict(tx, {
            opId: op.opId,
            entityType: op.entityType,
            entityId: op.entityId,
            field: c.field,
            baseValue: c.baseValue,
            currentValue: c.currentValue,
            proposedValue: c.proposedValue,
            authorId: deps.authorId,
          });
        }
        return {
          opId: op.opId,
          result: 'conflict',
          conflicts,
          entityId: op.entityId,
        } as const;
      }

      const created = await tx.beneficiary.create({
        data: {
          id: op.entityId,
          firstName: (fields.firstName as string | null) ?? null,
          lastName: (fields.lastName as string | null) ?? null,
          email: (fields.email as string | null) ?? null,
          genderCt: (fields.genderCt as string | null) ?? null,
          gradeLevel: (fields.gradeLevel as string | null) ?? null,
          cityCt: (fields.cityCt as string | null) ?? null,
          teacherCt: (fields.teacherCt as string | null) ?? null,
          birthDate: fields.birthDate ? new Date(fields.birthDate as string | number) : null,
          photo: (fields.photo as string | null) ?? null,
          status: ((fields.status as string | null) ?? 'active'),
          officeId,
          version: 1,
          lastSyncedAt: new Date(),
          updatedAt: Date.now(),
        },
      });

      await recordVersion(tx, op.entityType, op.entityId, created.version, rowToSnapshot(created as unknown as Record<string, unknown>, op.entityType));
      await recordOp(tx, {
        opId: op.opId,
        entityType: op.entityType,
        entityId: op.entityId,
        kind: 'create',
        authorId: deps.authorId,
        deviceId: op.deviceId ?? null,
        result: 'applied',
        resultVersion: created.version,
      });
      return { opId: op.opId, result: 'applied', version: created.version, entityId: op.entityId } as const;
    }
    throw new Error(`sync: unknown entityType ${op.entityType}`);
  });
}

async function applyUpdate(
  ctx: RequestContext,
  deps: ApplyDeps,
  op: SyncOp,
): Promise<OpOutcome> {
  const fields = whitelistFields(op.entityType, op.fields);

  return ctx.prisma.$transaction(async (tx) => {
    if (op.entityType !== 'beneficiary') throw new Error(`sync: unknown entityType ${op.entityType}`);

    const current = await tx.beneficiary.findUnique({ where: { id: op.entityId } });
    if (!current || current.softDelete) {
      await recordOp(tx, {
        opId: op.opId,
        entityType: op.entityType,
        entityId: op.entityId,
        kind: 'update',
        authorId: deps.authorId,
        deviceId: op.deviceId ?? null,
        result: 'dropped',
      });
      throw new NotFoundError('entity_not_found');
    }
    if (!SYNC_REGISTRY[op.entityType].canAccess(deps, current)) {
      await recordOp(tx, {
        opId: op.opId,
        entityType: op.entityType,
        entityId: op.entityId,
        kind: 'update',
        authorId: deps.authorId,
        deviceId: op.deviceId ?? null,
        result: 'dropped',
      });
      throw new ForbiddenError('entity_scope_denied');
    }

    // Fast path — no version skew → straight apply.
    if (op.baseVersion === current.version) {
      const data: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(fields)) data[k] = v === undefined ? null : v;
      if (fields.birthDate !== undefined) data.birthDate = fields.birthDate ? new Date(fields.birthDate as string | number) : null;
      const updated = await tx.beneficiary.update({
        where: { id: op.entityId },
        data: {
          ...(data as Prisma.beneficiaryUpdateInput),
          version: { increment: 1 },
          lastSyncedAt: new Date(),
          updatedAt: Date.now(),
        },
      });
      await recordVersion(tx, op.entityType, op.entityId, updated.version, rowToSnapshot(updated as unknown as Record<string, unknown>, op.entityType));
      await pruneVersions(ctx.prisma, op.entityType, op.entityId, MAX_VERSION_SKEW).catch(() => {});
      await recordOp(tx, {
        opId: op.opId,
        entityType: op.entityType,
        entityId: op.entityId,
        kind: 'update',
        authorId: deps.authorId,
        deviceId: op.deviceId ?? null,
        result: 'applied',
        resultVersion: updated.version,
      });
      return { opId: op.opId, result: 'applied', version: updated.version, entityId: op.entityId } as const;
    }

    // Slow path — version skew. Need the base snapshot.
    if (op.baseVersion === null || current.version - op.baseVersion > MAX_VERSION_SKEW) {
      await recordOp(tx, {
        opId: op.opId,
        entityType: op.entityType,
        entityId: op.entityId,
        kind: 'update',
        authorId: deps.authorId,
        deviceId: op.deviceId ?? null,
        result: 'dropped',
      });
      // Context lost — client must refresh and redo.
      throw new ConflictError('sync_context_lost');
    }
    const baseRow = await findSnapshotAtVersion(ctx.prisma, op.entityType, op.entityId, op.baseVersion);
    if (!baseRow) {
      await recordOp(tx, {
        opId: op.opId,
        entityType: op.entityType,
        entityId: op.entityId,
        kind: 'update',
        authorId: deps.authorId,
        deviceId: op.deviceId ?? null,
        result: 'dropped',
      });
      throw new ConflictError('sync_context_lost');
    }
    const base = baseRow.snapshot as Record<string, unknown>;
    const merge = threeWayMerge(base, rowToSnapshot(current as unknown as Record<string, unknown>, op.entityType), fields);

    if (merge.conflicts.length > 0) {
      for (const c of merge.conflicts) {
        await recordConflict(tx, {
          opId: op.opId,
          entityType: op.entityType,
          entityId: op.entityId,
          field: c.field,
          baseValue: c.baseValue,
          currentValue: c.currentValue,
          proposedValue: c.proposedValue,
          authorId: deps.authorId,
        });
      }
      await recordOp(tx, {
        opId: op.opId,
        entityType: op.entityType,
        entityId: op.entityId,
        kind: 'update',
        authorId: deps.authorId,
        deviceId: op.deviceId ?? null,
        result: 'conflict',
        resultVersion: current.version,
      });
      return {
        opId: op.opId,
        result: 'conflict',
        conflicts: merge.conflicts,
        entityId: op.entityId,
      } as const;
    }

    if (Object.keys(merge.accept).length === 0) {
      // Everything dropped — record op, no DB write.
      await recordOp(tx, {
        opId: op.opId,
        entityType: op.entityType,
        entityId: op.entityId,
        kind: 'update',
        authorId: deps.authorId,
        deviceId: op.deviceId ?? null,
        result: 'dropped',
        resultVersion: current.version,
      });
      return { opId: op.opId, result: 'dropped', reason: 'no_op_after_merge', entityId: op.entityId } as const;
    }

    const data: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(merge.accept)) data[k] = v === undefined ? null : v;
    if (merge.accept.birthDate !== undefined) {
      data.birthDate = merge.accept.birthDate ? new Date(merge.accept.birthDate as string | number) : null;
    }
    const updated = await tx.beneficiary.update({
      where: { id: op.entityId },
      data: {
        ...(data as Prisma.beneficiaryUpdateInput),
        version: { increment: 1 },
        lastSyncedAt: new Date(),
        updatedAt: Date.now(),
      },
    });
    await recordVersion(tx, op.entityType, op.entityId, updated.version, rowToSnapshot(updated as unknown as Record<string, unknown>, op.entityType));
    await recordOp(tx, {
      opId: op.opId,
      entityType: op.entityType,
      entityId: op.entityId,
      kind: 'update',
      authorId: deps.authorId,
      deviceId: op.deviceId ?? null,
      result: 'applied',
      resultVersion: updated.version,
    });
    return { opId: op.opId, result: 'applied', version: updated.version, entityId: op.entityId } as const;
  });
}

async function applyDelete(
  ctx: RequestContext,
  deps: ApplyDeps,
  op: SyncOp,
): Promise<OpOutcome> {
  return ctx.prisma.$transaction(async (tx) => {
    if (op.entityType !== 'beneficiary') throw new Error(`sync: unknown entityType ${op.entityType}`);
    const current = await tx.beneficiary.findUnique({ where: { id: op.entityId } });
    if (!current) {
      await recordOp(tx, {
        opId: op.opId,
        entityType: op.entityType,
        entityId: op.entityId,
        kind: 'delete',
        authorId: deps.authorId,
        deviceId: op.deviceId ?? null,
        result: 'dropped',
      });
      return { opId: op.opId, result: 'dropped', reason: 'not_found', entityId: op.entityId } as const;
    }
    if (!SYNC_REGISTRY[op.entityType].canAccess(deps, current)) {
      throw new ForbiddenError('entity_scope_denied');
    }
    if (op.baseVersion !== null && op.baseVersion !== current.version) {
      // Concurrent edit happened — the deleter saw an older version.
      await recordOp(tx, {
        opId: op.opId,
        entityType: op.entityType,
        entityId: op.entityId,
        kind: 'delete',
        authorId: deps.authorId,
        deviceId: op.deviceId ?? null,
        result: 'conflict',
        resultVersion: current.version,
      });
      return {
        opId: op.opId,
        result: 'conflict',
        conflicts: [{ field: '__delete__', baseValue: op.baseVersion, currentValue: current.version, proposedValue: 'delete' }],
        entityId: op.entityId,
      } as const;
    }
    const updated = await tx.beneficiary.update({
      where: { id: op.entityId },
      data: {
        softDelete: true,
        version: { increment: 1 },
        lastSyncedAt: new Date(),
        updatedAt: Date.now(),
      },
    });
    await recordOp(tx, {
      opId: op.opId,
      entityType: op.entityType,
      entityId: op.entityId,
      kind: 'delete',
      authorId: deps.authorId,
      deviceId: op.deviceId ?? null,
      result: 'applied',
      resultVersion: updated.version,
    });
    return { opId: op.opId, result: 'applied', version: updated.version, entityId: op.entityId } as const;
  });
}

// ─── Pull ─────────────────────────────────────────────────────────────────────

/** Pull incremental beneficiary rows for the authenticated user's offices. */
export async function pullBeneficiariesService(
  ctx: RequestContext,
  opts: { officeIds: string[]; since: Date | null; limit: number },
) {
  return pullBeneficiaries(ctx.prisma, opts);
}

// ─── Conflicts ────────────────────────────────────────────────────────────────

/** List unresolved sync conflicts for the authenticated user. */
export async function listConflictsService(
  ctx: RequestContext,
  authorId: string,
) {
  return listConflictsForAuthor(ctx.prisma, authorId);
}

/** Resolve a conflict row. Throws if the conflict does not belong to the caller. */
export type ConflictResolution = 'dropped' | 'kept_current' | 'accepted_proposed' | 'merged';

export async function resolveConflictService(
  ctx: RequestContext,
  conflictId: string,
  callerId: string,
  resolution: ConflictResolution,
) {
  const conflict = await findConflictById(ctx.prisma, conflictId);
  if (!conflict) throw new NotFoundError('conflict_not_found');
  if (conflict.authorId !== callerId) throw new ForbiddenError('conflict_not_owned');
  if (conflict.resolvedAt) {
    // Idempotent — re-resolving is fine, return current state.
    return { conflict, alreadyResolved: true };
  }
  await resolveConflict(ctx.prisma, conflictId, resolution);
  return {
    conflict: { ...conflict, resolvedAt: new Date(), resolution },
    alreadyResolved: false,
  };
}
