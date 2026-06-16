import { ROLES } from '@ga10/shared';
import type { PrismaClient } from '@prisma/client';
import type { RequestContext } from '../http/context';
import { BadRequestError, ForbiddenError } from '../http/errors';
import { storage } from '../storage';
import { writeAppLog } from '../repositories/system-log.repository';
import { resolveLogActors, type LogActor } from './_actors';
import type { LogPurgeBody } from '../http/schemas/logs';

// Hard cap on a single archive-and-delete operation. The whole result set is
// loaded into memory to build one JSON document, so we bound it; a larger range
// must be split (the client surfaces `range_too_large`).
const MAX_ROWS = 50_000;

// Per-model operations bound to the request's Prisma client. Each case builds a
// correctly-typed `where` for its delegate, so there is no dynamic model access
// (no `any`). `fetch` returns `unknown[]` — every model row is JSON-serializable.
interface ModelOps {
  count(from: Date, to: Date): Promise<number>;
  fetch(from: Date, to: Date): Promise<unknown[]>;
  del(from: Date, to: Date): Promise<{ count: number }>;
}

function getModelOps(prisma: PrismaClient, model: LogPurgeBody['model']): ModelOps {
  const range = (from: Date, to: Date) => ({ gte: from, lte: to });
  switch (model) {
    case 'system_log':
      return {
        count: (f, t) => prisma.system_log.count({ where: { createdAt: range(f, t) } }),
        fetch: (f, t) => prisma.system_log.findMany({ where: { createdAt: range(f, t) }, orderBy: { id: 'asc' } }),
        del: (f, t) => prisma.system_log.deleteMany({ where: { createdAt: range(f, t) } }),
      };
    case 'unified_application_log':
      return {
        count: (f, t) => prisma.unified_application_log.count({ where: { createdAt: range(f, t) } }),
        fetch: (f, t) => prisma.unified_application_log.findMany({ where: { createdAt: range(f, t) }, orderBy: { id: 'asc' } }),
        del: (f, t) => prisma.unified_application_log.deleteMany({ where: { createdAt: range(f, t) } }),
      };
    case 'audit_access_log':
      return {
        count: (f, t) => prisma.audit_access_log.count({ where: { createdAt: range(f, t) } }),
        fetch: (f, t) => prisma.audit_access_log.findMany({ where: { createdAt: range(f, t) }, orderBy: { id: 'asc' } }),
        del: (f, t) => prisma.audit_access_log.deleteMany({ where: { createdAt: range(f, t) } }),
      };
    case 'user_login_log':
      return {
        count: (f, t) => prisma.user_login_log.count({ where: { createdAt: range(f, t) } }),
        fetch: (f, t) => prisma.user_login_log.findMany({ where: { createdAt: range(f, t) }, orderBy: { id: 'asc' } }),
        del: (f, t) => prisma.user_login_log.deleteMany({ where: { createdAt: range(f, t) } }),
      };
    case 'entity_audit_log':
      return {
        count: (f, t) => prisma.entity_audit_log.count({ where: { createdAt: range(f, t) } }),
        fetch: (f, t) => prisma.entity_audit_log.findMany({ where: { createdAt: range(f, t) }, orderBy: { id: 'asc' } }),
        del: (f, t) => prisma.entity_audit_log.deleteMany({ where: { createdAt: range(f, t) } }),
      };
    case 'session':
      return {
        count: (f, t) => prisma.session.count({ where: { createdAt: range(f, t) } }),
        fetch: (f, t) => prisma.session.findMany({ where: { createdAt: range(f, t) }, orderBy: { id: 'asc' } }),
        del: (f, t) => prisma.session.deleteMany({ where: { createdAt: range(f, t) } }),
      };
    case 'dms_log':
      return {
        count: (f, t) => prisma.dms_log.count({ where: { createdAt: range(f, t) } }),
        fetch: (f, t) => prisma.dms_log.findMany({ where: { createdAt: range(f, t) }, orderBy: { id: 'asc' } }),
        del: (f, t) => prisma.dms_log.deleteMany({ where: { createdAt: range(f, t) } }),
      };
    case 'library_log':
      return {
        count: (f, t) => prisma.library_log.count({ where: { createdAt: range(f, t) } }),
        fetch: (f, t) => prisma.library_log.findMany({ where: { createdAt: range(f, t) }, orderBy: { id: 'asc' } }),
        del: (f, t) => prisma.library_log.deleteMany({ where: { createdAt: range(f, t) } }),
      };
    case 'comms_log':
      return {
        count: (f, t) => prisma.comms_log.count({ where: { createdAt: range(f, t) } }),
        fetch: (f, t) => prisma.comms_log.findMany({ where: { createdAt: range(f, t) }, orderBy: { id: 'asc' } }),
        del: (f, t) => prisma.comms_log.deleteMany({ where: { createdAt: range(f, t) } }),
      };
    case 'ai_prompt_log':
      return {
        count: (f, t) => prisma.ai_prompt_log.count({ where: { createdAt: range(f, t) } }),
        fetch: (f, t) => prisma.ai_prompt_log.findMany({ where: { createdAt: range(f, t) }, orderBy: { id: 'asc' } }),
        del: (f, t) => prisma.ai_prompt_log.deleteMany({ where: { createdAt: range(f, t) } }),
      };
    case 'anonymizer_log':
      return {
        count: (f, t) => prisma.anonymizer_log.count({ where: { createdAt: range(f, t) } }),
        fetch: (f, t) => prisma.anonymizer_log.findMany({ where: { createdAt: range(f, t) }, orderBy: { id: 'asc' } }),
        del: (f, t) => prisma.anonymizer_log.deleteMany({ where: { createdAt: range(f, t) } }),
      };
    case 'retention_audit_log':
      return {
        count: (f, t) => prisma.retention_audit_log.count({ where: { ranAt: range(f, t) } }),
        fetch: (f, t) => prisma.retention_audit_log.findMany({ where: { ranAt: range(f, t) }, orderBy: { id: 'asc' } }),
        del: (f, t) => prisma.retention_audit_log.deleteMany({ where: { ranAt: range(f, t) } }),
      };
  }
}

// Strip path separators / traversal and force a `.json` suffix. The key prefix
// keeps purges grouped per model in object storage.
function safeFileName(name: string): string {
  const base = name.replace(/[/\\]/g, '_').replace(/\.\./g, '_').replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 200);
  return base.toLowerCase().endsWith('.json') ? base : `${base}.json`;
}

export interface PurgeResult {
  deletedCount: number;
  archiveKey: string;
  fileName: string;
  downloadUrl: string;
}

export async function purgeLogsService(ctx: RequestContext, input: LogPurgeBody): Promise<PurgeResult> {
  // Destructive + irreversible (the file is the only copy): super-admin only.
  if (!ctx.user?.roles?.includes(ROLES.SUPER_ADMIN)) throw new ForbiddenError();

  const from = new Date(input.from);
  const to = new Date(input.to);
  if (from > to) throw new BadRequestError('invalid_range');

  const ops = getModelOps(ctx.prisma, input.model);

  const count = await ops.count(from, to);
  if (count === 0) throw new BadRequestError('no_rows_in_range');
  if (count > MAX_ROWS) throw new BadRequestError('range_too_large');

  const rows = await ops.fetch(from, to);

  const meta = {
    model: input.model,
    from: from.toISOString(),
    to: to.toISOString(),
    reason: input.reason,
    deletedBy: { id: ctx.user.id, email: ctx.user.email },
    deletedAt: new Date().toISOString(),
    count: rows.length,
    fileName: input.fileName,
  };

  const fileName = safeFileName(input.fileName);
  const archiveKey = `log-archives/${input.model}/${fileName}`;

  // Write the physical archive FIRST — if storage fails we must not delete.
  await storage.put(archiveKey, Buffer.from(JSON.stringify({ meta, rows }, null, 2), 'utf8'), 'application/json');

  // Then delete the rows and record the purge in the registry.
  const delRes = await ops.del(from, to);
  await ctx.prisma.log_deletion_archive.create({
    data: {
      model: input.model,
      fromDate: from,
      toDate: to,
      deletedCount: delRes.count,
      archiveKey,
      fileName,
      reason: input.reason,
      deletedById: ctx.user.id,
    },
  });

  await writeAppLog(ctx.prisma, {
    userId: ctx.user.id,
    ipAddress: ctx.ip,
    module: 'admin.logs',
    actionType: 'log_purge',
    level: 'warn',
    metadata: { model: input.model, from: meta.from, to: meta.to, count: delRes.count, archiveKey },
  });

  const downloadUrl = await storage.presign(archiveKey, 'get', 3600);
  return { deletedCount: delRes.count, archiveKey, fileName, downloadUrl };
}

export interface DeletionArchiveItem {
  id: string;
  model: string;
  fromDate: string;
  toDate: string;
  deletedCount: number;
  fileName: string;
  reason: string;
  createdAt: string;
  actor: LogActor | null;
  downloadUrl: string;
}

// List past archive-and-delete operations from the `log_deletion_archive`
// registry (so we ONLY surface deletion archives — never other objects that may
// live in the same storage prefix). Each row gets a fresh presigned download URL
// and the acting user resolved to name + email. Super-admin only.
export async function listDeletionArchivesService(
  ctx: RequestContext,
  opts?: { limit?: number; model?: string },
): Promise<{ items: DeletionArchiveItem[] }> {
  if (!ctx.user?.roles?.includes(ROLES.SUPER_ADMIN)) throw new ForbiddenError();

  const rows = await ctx.prisma.log_deletion_archive.findMany({
    where: opts?.model ? { model: opts.model } : undefined,
    orderBy: { createdAt: 'desc' },
    take: Math.min(Math.max(opts?.limit ?? 100, 1), 200),
  });

  const actors = await resolveLogActors(ctx.prisma, rows.map((r) => r.deletedById));

  const items = await Promise.all(
    rows.map(async (r): Promise<DeletionArchiveItem> => ({
      id: r.id,
      model: r.model,
      fromDate: r.fromDate.toISOString(),
      toDate: r.toDate.toISOString(),
      deletedCount: r.deletedCount,
      fileName: r.fileName,
      reason: r.reason,
      createdAt: r.createdAt.toISOString(),
      actor: r.deletedById ? actors.get(r.deletedById) ?? null : null,
      downloadUrl: await storage.presign(r.archiveKey, 'get', 3600),
    })),
  );

  return { items };
}
