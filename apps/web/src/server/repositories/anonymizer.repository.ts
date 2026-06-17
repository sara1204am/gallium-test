import { Prisma, type PrismaClient } from '@prisma/client';
import type { AnonymizerEntityType } from '@ga10/shared/types/anonymizer';

export interface AnonymizerLogRow {
  id: string;
  entityType: string;
  entityId: string;
  requestedBy: string;
  fieldsRedacted: string[];
  status: string;
  error: string | null;
  jobId: string | null;
  createdAt: Date;
  completedAt: Date | null;
}

/** In-flight statuses that block a duplicate job for the same entity. */
const ACTIVE_STATUSES = ['PENDING', 'QUEUED', 'DETECTING', 'REDACTING'];

export async function listLogs(
  prisma: PrismaClient,
  opts: { status: 'all' | 'FAILED'; cursor?: string; take: number; entityId?: string },
): Promise<AnonymizerLogRow[]> {
  const where: Prisma.anonymizer_logWhereInput = {};
  if (opts.status === 'FAILED') where.status = 'FAILED';
  if (opts.entityId) where.entityId = opts.entityId;
  return prisma.anonymizer_log.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    take: opts.take + 1,
    cursor: opts.cursor ? { id: opts.cursor } : undefined,
    skip: opts.cursor ? 1 : 0,
  }) as Promise<AnonymizerLogRow[]>;
}

export async function findActiveLog(
  prisma: PrismaClient,
  entityType: string,
  entityId: string,
): Promise<{ id: string } | null> {
  return prisma.anonymizer_log.findFirst({
    where: { entityType, entityId, status: { in: ACTIVE_STATUSES } },
    select: { id: true },
  });
}

export async function createLog(
  prisma: PrismaClient,
  data: { entityType: string; entityId: string; requestedBy: string },
): Promise<{ id: string }> {
  return prisma.anonymizer_log.create({
    // fields_redacted is NOT NULL with no DB default → set the empty array.
    data: { ...data, status: 'PENDING', fieldsRedacted: [] },
    select: { id: true },
  });
}

export async function setLogJobId(prisma: PrismaClient, logId: string, jobId: string): Promise<void> {
  await prisma.anonymizer_log.update({ where: { id: logId }, data: { jobId } });
}

// ─── Stats ────────────────────────────────────────────────────────────────────

export interface AnonymizerStatsRow {
  total: number;
  last30: number;
  done: number;
  failed: number;
  topFields: { name: string; count: number }[];
}

export async function computeStats(prisma: PrismaClient): Promise<AnonymizerStatsRow> {
  const since = new Date(Date.now() - 30 * 86_400_000);
  const [total, last30, done, failed, top] = await Promise.all([
    prisma.anonymizer_log.count(),
    prisma.anonymizer_log.count({ where: { createdAt: { gte: since } } }),
    prisma.anonymizer_log.count({ where: { status: 'DONE' } }),
    prisma.anonymizer_log.count({ where: { status: 'FAILED' } }),
    prisma.$queryRaw<{ name: string; count: bigint }[]>(Prisma.sql`
      SELECT unnest(fields_redacted) AS name, count(*)::bigint AS count
      FROM anonymizer_log
      WHERE status = 'DONE'
      GROUP BY name
      ORDER BY count DESC, name ASC
      LIMIT 3
    `),
  ]);
  return {
    total,
    last30,
    done,
    failed,
    topFields: top.map((r) => ({ name: r.name, count: Number(r.count) })),
  };
}

// ─── Entity search + record fetch (for autocomplete + field preview) ───────────

export interface EntitySearchRow {
  id: string;
  name: string;
  sub: string;
  office: string;
  initials: string;
}

function initials(...parts: (string | null | undefined)[]): string {
  const letters = parts
    .filter((p): p is string => !!p && p.trim().length > 0)
    .map((p) => p.trim()[0]!.toUpperCase());
  return letters.slice(0, 2).join('') || '?';
}

export async function searchEntities(
  prisma: PrismaClient,
  entityType: AnonymizerEntityType,
  q: string,
): Promise<EntitySearchRow[]> {
  const contains = { contains: q, mode: 'insensitive' as const };
  if (entityType === 'beneficiary') {
    const rows = await prisma.beneficiary.findMany({
      where: {
        softDelete: false,
        OR: [{ firstName: contains }, { lastName: contains }, { email: contains }, { username: contains }],
      },
      select: { id: true, firstName: true, lastName: true, email: true, office: { select: { code: true, name: true } } },
      take: 10,
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((r) => ({
      id: r.id,
      name: [r.firstName, r.lastName].filter(Boolean).join(' ') || r.id,
      sub: r.email ?? '',
      office: r.office?.code ?? r.office?.name ?? '',
      initials: initials(r.firstName, r.lastName),
    }));
  }
  if (entityType === 'user') {
    const rows = await prisma.user.findMany({
      where: {
        softDelete: false,
        OR: [{ firstName: contains }, { lastName: contains }, { email: contains }, { username: contains }],
      },
      select: { id: true, firstName: true, lastName: true, email: true },
      take: 10,
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((r) => ({
      id: r.id,
      name: [r.firstName, r.lastName].filter(Boolean).join(' ') || r.id,
      sub: r.email ?? '',
      office: '',
      initials: initials(r.firstName, r.lastName),
    }));
  }
  // office
  const rows = await prisma.office.findMany({
    where: { softDelete: false, OR: [{ name: contains }, { code: contains }] },
    select: { id: true, name: true, code: true },
    take: 10,
    orderBy: { name: 'asc' },
  });
  return rows.map((r) => ({
    id: r.id,
    name: r.name ?? r.code,
    sub: r.code,
    office: '',
    initials: initials(r.name ?? r.code),
  }));
}

export interface BulkCandidateRow {
  id: string;
  name: string;
  email: string;
  office: string;
  status: string;
  pending: boolean;
}

/** Build the per-entity candidate rows (without the pending flag). One query per
 *  entity type, mirroring `searchEntities`/`getEntityRecord`. Capped at `take`
 *  so the GET listing never exceeds the POST's `entityIds` max (50) — keeps the
 *  two endpoints aligned without client-side slicing. */
async function fetchCandidateRows(
  prisma: PrismaClient,
  entityType: AnonymizerEntityType,
  take: number,
): Promise<Omit<BulkCandidateRow, 'pending'>[]> {
  if (entityType === 'beneficiary') {
    const rows = await prisma.beneficiary.findMany({
      where: { softDelete: false },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        email: true,
        status: true,
        office: { select: { code: true, name: true } },
      },
      take,
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((r) => ({
      id: r.id,
      name: [r.firstName, r.lastName].filter(Boolean).join(' ') || r.id,
      email: r.email ?? '',
      office: r.office?.code ?? r.office?.name ?? '',
      status: r.status ?? 'active',
    }));
  }
  if (entityType === 'user') {
    const rows = await prisma.user.findMany({
      where: { softDelete: false },
      select: { id: true, firstName: true, lastName: true, email: true, status: true },
      take,
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((r) => ({
      id: r.id,
      name: [r.firstName, r.lastName].filter(Boolean).join(' ') || r.id,
      email: r.email ?? '',
      office: '',
      status: r.status ?? 'active',
    }));
  }
  // office — has no email field; `status` is a boolean → coerce to a display string.
  const rows = await prisma.office.findMany({
    where: { softDelete: false },
    select: { id: true, name: true, code: true, status: true },
    take,
    orderBy: { name: 'asc' },
  });
  return rows.map((r) => ({
    id: r.id,
    name: r.name ?? r.code,
    email: '',
    office: '',
    status: r.status ? 'active' : 'inactive',
  }));
}

/** Records of `entityType` available for bulk anonymization, flagged if a job is
 *  in flight. */
export async function listBulkCandidates(
  prisma: PrismaClient,
  entityType: AnonymizerEntityType,
  take = 50,
): Promise<BulkCandidateRow[]> {
  const rows = await fetchCandidateRows(prisma, entityType, take);
  const active = await prisma.anonymizer_log.findMany({
    where: { entityType, entityId: { in: rows.map((r) => r.id) }, status: { in: ACTIVE_STATUSES } },
    select: { entityId: true },
  });
  const activeSet = new Set(active.map((a) => a.entityId));
  return rows.map((r) => ({ ...r, pending: activeSet.has(r.id) }));
}

export async function getEntityRecord(
  prisma: PrismaClient,
  entityType: AnonymizerEntityType,
  entityId: string,
): Promise<Record<string, unknown> | null> {
  if (entityType === 'beneficiary') {
    return prisma.beneficiary.findUnique({ where: { id: entityId } }) as Promise<Record<string, unknown> | null>;
  }
  if (entityType === 'user') {
    return prisma.user.findUnique({ where: { id: entityId } }) as Promise<Record<string, unknown> | null>;
  }
  return prisma.office.findUnique({ where: { id: entityId } }) as Promise<Record<string, unknown> | null>;
}
