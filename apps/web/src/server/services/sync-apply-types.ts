// Shared apply-path types for the SyncEngine v3 service and the per-entity
// apply services (REG-002..REG-005).
//
// This module exists to break the import cycle that would otherwise form:
//   sync.service ──▶ sync-registry ──▶ sync-<entity>.service ──▶ sync.service
// By hoisting the op/outcome/deps types here, the per-entity apply services and
// the registry can both depend on these contracts without depending on
// `sync.service` (which holds the orchestration + beneficiary 3-way merge).
import type { Prisma } from '@prisma/client';
import type { RequestContext } from '../http/context';
import type { CriticalSyncEntityType } from './sync-registry';

/** The entity types the apply path can write. */
export type SyncEntityType = CriticalSyncEntityType;

/** A single client op as the server understands it (authorId pinned from JWT). */
export interface SyncOp {
  opId: string; // UUIDv7 from client
  entityType: SyncEntityType;
  entityId: string;
  kind: 'create' | 'update' | 'delete';
  fields: Record<string, unknown>;
  baseVersion: number | null;
  authorId: string;
  authoredAt: number; // client clock, advisory only
  deviceId?: string;
}

export interface ConflictRow {
  field: string;
  baseValue: unknown;
  currentValue: unknown;
  proposedValue: unknown;
}

export type OpOutcome =
  | { opId: string; result: 'applied'; version: number; entityId: string }
  | { opId: string; result: 'dropped'; reason: string; entityId: string }
  | { opId: string; result: 'conflict'; conflicts: ConflictRow[]; entityId: string };

/** Office-scope + author claims handed to every apply function. */
export interface ApplyDeps {
  authorId: string;
  roles: string[];
  officeIds: string[];
}

/**
 * Per-entity apply contract (architecture §1). The function runs INSIDE the
 * transaction opened by `sync.service.applyOp`, so it must use `tx` for every
 * DB write and never open a nested transaction. Idempotency, author-pinning and
 * the cascade `parent_not_found` gate are already handled by `applyOp` before
 * the apply function is invoked.
 */
export type SyncEntityApply = (
  ctx: RequestContext,
  deps: ApplyDeps,
  op: SyncOp,
  tx: Prisma.TransactionClient,
) => Promise<OpOutcome>;
