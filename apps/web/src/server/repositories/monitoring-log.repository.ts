// Keyset list functions for the 7 monitoring log sources surfaced in the
// /admin/logs admin dashboard. Each mirrors `listSystemLogs`: `take: limit + 1`,
// slice to `limit`, derive `nextCursor` from the last row's id, `orderBy
// createdAt desc` (retention: `ranAt desc`), cursor via `{ cursor: { id }, skip: 1 }`.
// Rows are returned raw (full models) so the detail modal has every column;
// the service layer enriches them with the resolved actor.
import type { PrismaClient } from '@prisma/client';

function dateRange(from?: Date, to?: Date) {
  if (!from && !to) return {};
  return {
    createdAt: {
      ...(from ? { gte: from } : {}),
      ...(to ? { lte: to } : {}),
    },
  };
}

// ─── Auth (user_login_log) ────────────────────────────────────────────────────
export async function listAuthLogs(
  prisma: PrismaClient,
  opts: {
    cursor?: string;
    limit: number;
    userId?: string;
    actionType?: string;
    status?: string;
    from?: Date;
    to?: Date;
  },
) {
  const rows = await prisma.user_login_log.findMany({
    where: {
      isArchived: false,
      ...(opts.userId ? { userId: opts.userId } : {}),
      ...(opts.actionType ? { actionType: opts.actionType } : {}),
      ...(opts.status ? { status: opts.status } : {}),
      ...dateRange(opts.from, opts.to),
    },
    orderBy: { createdAt: 'desc' },
    take: opts.limit + 1,
    ...(opts.cursor ? { cursor: { id: opts.cursor }, skip: 1 } : {}),
  });
  const hasMore = rows.length > opts.limit;
  const page = hasMore ? rows.slice(0, opts.limit) : rows;
  return { rows: page, nextCursor: hasMore ? (page[page.length - 1]?.id ?? null) : null };
}

// ─── DMS (dms_log) ────────────────────────────────────────────────────────────
export async function listDmsLogs(
  prisma: PrismaClient,
  opts: {
    cursor?: string;
    limit: number;
    userId?: string;
    actionType?: string;
    model?: string;
    from?: Date;
    to?: Date;
  },
) {
  const rows = await prisma.dms_log.findMany({
    where: {
      isArchived: false,
      ...(opts.userId ? { userId: opts.userId } : {}),
      ...(opts.actionType ? { actionType: opts.actionType } : {}),
      ...(opts.model ? { model: opts.model } : {}),
      ...dateRange(opts.from, opts.to),
    },
    orderBy: { createdAt: 'desc' },
    take: opts.limit + 1,
    ...(opts.cursor ? { cursor: { id: opts.cursor }, skip: 1 } : {}),
  });
  const hasMore = rows.length > opts.limit;
  const page = hasMore ? rows.slice(0, opts.limit) : rows;
  return { rows: page, nextCursor: hasMore ? (page[page.length - 1]?.id ?? null) : null };
}

// ─── AI usage (ai_prompt_log) ─────────────────────────────────────────────────
export async function listAiUsageLogs(
  prisma: PrismaClient,
  opts: {
    cursor?: string;
    limit: number;
    userId?: string;
    feature?: string;
    surface?: string;
    status?: string;
    from?: Date;
    to?: Date;
  },
) {
  const rows = await prisma.ai_prompt_log.findMany({
    where: {
      ...(opts.userId ? { userId: opts.userId } : {}),
      ...(opts.feature ? { feature: opts.feature } : {}),
      ...(opts.surface ? { surface: opts.surface } : {}),
      ...(opts.status ? { status: opts.status } : {}),
      ...dateRange(opts.from, opts.to),
    },
    orderBy: { createdAt: 'desc' },
    take: opts.limit + 1,
    ...(opts.cursor ? { cursor: { id: opts.cursor }, skip: 1 } : {}),
  });
  const hasMore = rows.length > opts.limit;
  const page = hasMore ? rows.slice(0, opts.limit) : rows;
  return { rows: page, nextCursor: hasMore ? (page[page.length - 1]?.id ?? null) : null };
}

// ─── Comms (comms_log) ────────────────────────────────────────────────────────
export async function listCommsLogs(
  prisma: PrismaClient,
  opts: {
    cursor?: string;
    limit: number;
    userId?: string;
    actionType?: string;
    direction?: string;
    from?: Date;
    to?: Date;
  },
) {
  const rows = await prisma.comms_log.findMany({
    where: {
      ...(opts.userId ? { userId: opts.userId } : {}),
      ...(opts.actionType ? { actionType: opts.actionType } : {}),
      ...(opts.direction ? { direction: opts.direction } : {}),
      ...dateRange(opts.from, opts.to),
    },
    orderBy: { createdAt: 'desc' },
    take: opts.limit + 1,
    ...(opts.cursor ? { cursor: { id: opts.cursor }, skip: 1 } : {}),
  });
  const hasMore = rows.length > opts.limit;
  const page = hasMore ? rows.slice(0, opts.limit) : rows;
  return { rows: page, nextCursor: hasMore ? (page[page.length - 1]?.id ?? null) : null };
}

// ─── Library (library_log) ────────────────────────────────────────────────────
export async function listLibraryLogs(
  prisma: PrismaClient,
  opts: {
    cursor?: string;
    limit: number;
    userId?: string;
    actionType?: string;
    from?: Date;
    to?: Date;
  },
) {
  const rows = await prisma.library_log.findMany({
    where: {
      ...(opts.userId ? { userId: opts.userId } : {}),
      ...(opts.actionType ? { actionType: opts.actionType } : {}),
      ...dateRange(opts.from, opts.to),
    },
    orderBy: { createdAt: 'desc' },
    take: opts.limit + 1,
    ...(opts.cursor ? { cursor: { id: opts.cursor }, skip: 1 } : {}),
  });
  const hasMore = rows.length > opts.limit;
  const page = hasMore ? rows.slice(0, opts.limit) : rows;
  return { rows: page, nextCursor: hasMore ? (page[page.length - 1]?.id ?? null) : null };
}

// ─── Anonymizer (anonymizer_log) ──────────────────────────────────────────────
export async function listAnonymizerLogs(
  prisma: PrismaClient,
  opts: {
    cursor?: string;
    limit: number;
    status?: string;
    entityType?: string;
    from?: Date;
    to?: Date;
  },
) {
  const rows = await prisma.anonymizer_log.findMany({
    where: {
      ...(opts.status ? { status: opts.status } : {}),
      ...(opts.entityType ? { entityType: opts.entityType } : {}),
      ...dateRange(opts.from, opts.to),
    },
    orderBy: { createdAt: 'desc' },
    take: opts.limit + 1,
    ...(opts.cursor ? { cursor: { id: opts.cursor }, skip: 1 } : {}),
  });
  const hasMore = rows.length > opts.limit;
  const page = hasMore ? rows.slice(0, opts.limit) : rows;
  return { rows: page, nextCursor: hasMore ? (page[page.length - 1]?.id ?? null) : null };
}

// ─── Retention (retention_audit_log) ──────────────────────────────────────────
// Keyset on `ranAt` (no createdAt column). Includes the policy's human-readable
// `label` so the modal can show which policy ran without a second lookup.
export async function listRetentionLogs(
  prisma: PrismaClient,
  opts: {
    cursor?: string;
    limit: number;
    policyId?: string;
    from?: Date;
    to?: Date;
  },
) {
  const rows = await prisma.retention_audit_log.findMany({
    where: {
      ...(opts.policyId ? { policyId: opts.policyId } : {}),
      ...((opts.from || opts.to)
        ? {
            ranAt: {
              ...(opts.from ? { gte: opts.from } : {}),
              ...(opts.to ? { lte: opts.to } : {}),
            },
          }
        : {}),
    },
    include: { policy: { select: { label: true } } },
    orderBy: { ranAt: 'desc' },
    take: opts.limit + 1,
    ...(opts.cursor ? { cursor: { id: opts.cursor }, skip: 1 } : {}),
  });
  const hasMore = rows.length > opts.limit;
  const page = hasMore ? rows.slice(0, opts.limit) : rows;
  return { rows: page, nextCursor: hasMore ? (page[page.length - 1]?.id ?? null) : null };
}
