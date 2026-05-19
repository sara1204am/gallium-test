// Prisma access for the three SyncEngine v3 tables (sync_op_log,
// entity_version_log, sync_conflict). Pure DB; merge logic lives in the
// service.
import type { PrismaClient, Prisma } from '@prisma/client';

// ─── sync_op_log (idempotency) ───────────────────────────────────────────────

export async function findApplied(prisma: PrismaClient, opId: string) {
  return prisma.sync_op_log.findUnique({
    where: { opId },
    select: { opId: true, result: true, resultVersion: true, entityId: true },
  });
}

export interface RecordOpInput {
  opId: string;
  entityType: string;
  entityId: string;
  kind: 'create' | 'update' | 'delete';
  authorId: string;
  deviceId?: string | null;
  result: 'applied' | 'conflict' | 'dropped';
  resultVersion?: number | null;
}

export async function recordOp(
  tx: Prisma.TransactionClient | PrismaClient,
  input: RecordOpInput,
) {
  await tx.sync_op_log.create({
    data: {
      opId: input.opId,
      entityType: input.entityType,
      entityId: input.entityId,
      kind: input.kind,
      authorId: input.authorId,
      deviceId: input.deviceId ?? null,
      result: input.result,
      resultVersion: input.resultVersion ?? null,
    },
  });
}

// ─── entity_version_log (3-way merge history) ────────────────────────────────

export async function recordVersion(
  tx: Prisma.TransactionClient | PrismaClient,
  entityType: string,
  entityId: string,
  version: number,
  snapshot: object,
) {
  await tx.entity_version_log.upsert({
    where: {
      entityType_entityId_version: { entityType, entityId, version },
    },
    create: { entityType, entityId, version, snapshot: snapshot as Prisma.InputJsonValue },
    update: {},
  });
}

export async function findSnapshotAtVersion(
  prisma: PrismaClient,
  entityType: string,
  entityId: string,
  version: number,
) {
  return prisma.entity_version_log.findFirst({
    where: { entityType, entityId, version },
    select: { snapshot: true },
  });
}

// Keep the last N versions only. Older rows are dropped — clients with a
// `baseVersion` older than that fall into the "context lost" branch and the
// UI asks them to refresh + redo their work. Default N=50 (config in the
// service layer).
export async function pruneVersions(
  prisma: PrismaClient,
  entityType: string,
  entityId: string,
  keep: number,
) {
  const rows = await prisma.entity_version_log.findMany({
    where: { entityType, entityId },
    orderBy: { version: 'desc' },
    select: { id: true, version: true },
    take: keep + 50, // small overshoot then prune
  });
  if (rows.length <= keep) return;
  const idsToDelete = rows.slice(keep).map((r) => r.id);
  await prisma.entity_version_log.deleteMany({ where: { id: { in: idsToDelete } } });
}

// ─── sync_conflict ───────────────────────────────────────────────────────────

export interface ConflictInput {
  opId: string;
  entityType: string;
  entityId: string;
  field: string;
  baseValue: unknown;
  currentValue: unknown;
  proposedValue: unknown;
  authorId: string;
}

export async function recordConflict(
  tx: Prisma.TransactionClient | PrismaClient,
  input: ConflictInput,
) {
  return tx.sync_conflict.create({
    data: {
      opId: input.opId,
      entityType: input.entityType,
      entityId: input.entityId,
      field: input.field,
      baseValue: (input.baseValue ?? null) as Prisma.InputJsonValue,
      currentValue: (input.currentValue ?? null) as Prisma.InputJsonValue,
      proposedValue: (input.proposedValue ?? null) as Prisma.InputJsonValue,
      authorId: input.authorId,
    },
    select: { id: true },
  });
}

export async function listConflictsForAuthor(prisma: PrismaClient, authorId: string) {
  return prisma.sync_conflict.findMany({
    where: { authorId, resolvedAt: null },
    orderBy: { detectedAt: 'desc' },
    take: 100,
  });
}

export async function findConflictById(prisma: PrismaClient, id: string) {
  return prisma.sync_conflict.findUnique({ where: { id } });
}

export async function resolveConflict(
  prisma: PrismaClient,
  id: string,
  resolution: 'kept_current' | 'accepted_proposed' | 'merged' | 'dropped',
) {
  await prisma.sync_conflict.update({
    where: { id },
    data: { resolvedAt: new Date(), resolution },
  });
}

// ─── Pull cursor — last server write seen by client ──────────────────────────

export interface PullPage<T> {
  items: T[];
  cursor: string | null; // ISO timestamp of newest row returned
  hasMore: boolean;
}

export async function pullBeneficiaries(
  prisma: PrismaClient,
  opts: { officeIds: string[]; since: Date | null; limit: number },
): Promise<PullPage<{
  id: string;
  version: number;
  lastSyncedAt: Date | null;
  data: Record<string, unknown>;
}>> {
  const sinceFilter = opts.since ? { lastSyncedAt: { gt: opts.since } } : {};
  const officeFilter = opts.officeIds.includes('*')
    ? {}
    : { officeId: { in: opts.officeIds } };
  const rows = await prisma.beneficiary.findMany({
    where: {
      softDelete: false,
      ...officeFilter,
      ...sinceFilter,
    },
    orderBy: { lastSyncedAt: 'asc' },
    take: opts.limit + 1,
  });
  const hasMore = rows.length > opts.limit;
  const items = (hasMore ? rows.slice(0, opts.limit) : rows).map((r) => ({
    id: r.id,
    version: r.version,
    lastSyncedAt: r.lastSyncedAt,
    data: {
      firstName: r.firstName,
      lastName: r.lastName,
      email: r.email,
      genderCt: r.genderCt,
      gradeLevel: r.gradeLevel,
      cityCt: r.cityCt,
      teacherCt: r.teacherCt,
      birthDate: r.birthDate,
      photo: r.photo,
      status: r.status,
      officeId: r.officeId,
    },
  }));
  const newest = items[items.length - 1]?.lastSyncedAt ?? null;
  return {
    items,
    cursor: newest ? newest.toISOString() : opts.since?.toISOString() ?? null,
    hasMore,
  };
}
