import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ForbiddenError, NotFoundError, ConflictError } from '@/server/http/errors';
import { enforce } from '@/server/auth/acl';
import { deleteRecords } from '@/server/services/data-import-registry.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface PrismaModel {
  findUnique(args: { where: Record<string, unknown> }): Promise<Record<string, unknown> | null>;
  update(args: { where: Record<string, unknown>; data: Record<string, unknown> }): Promise<{ id: string }>;
}

export const POST = withAuth<{ batchId: string }>(async ({ ctx, claims, params }) => {
  const { batchId } = params;

  if (!(await enforce(claims.roles, 'data_import:rollback', 'write'))) {
    throw new ForbiddenError('rollback_denied');
  }

  const batch = await ctx.prisma.data_import_batch.findUnique({ where: { id: batchId } });
  if (!batch) throw new NotFoundError('batch_not_found');
  if (batch.userId !== claims.sub) throw new ForbiddenError('not_owner');

  if (batch.status === 'ROLLED_BACK') {
    throw new ConflictError('already_rolled_back');
  }

  const snapshots = await ctx.prisma.entity_version_log.findMany({
    where: { importBatchId: batchId },
    orderBy: { createdAt: 'desc' },
  });

  const touched = new Set<string>();
  let restoredCount = 0;
  for (const snap of snapshots) {
    const key = `${snap.entityType}:${snap.entityId}`;
    if (touched.has(key)) continue;
    touched.add(key);
    const snapshot = snap.snapshot as Record<string, unknown>;
    try {
      const model = (ctx.prisma as unknown as Record<string, PrismaModel>)[snap.entityType];
      if (!model || typeof model.findUnique !== 'function') continue;
      const existing = await model.findUnique({ where: { id: snap.entityId } });
      if (!existing) continue;
      await model.update({ where: { id: snap.entityId }, data: { ...snapshot, updatedAt: Date.now() } });
      restoredCount++;
    } catch (err) {
      ctx.logger.warn({ err, entityType: snap.entityType, entityId: snap.entityId }, 'rollback: restore failed');
    }
  }

  const createdRows = await ctx.prisma.data_import_row.findMany({
    where: { batchId, operation: 'CREATE', status: 'DONE', entityId: { not: null } },
    select: { entityId: true },
  });

  const entityType = batch.entityType;
  const ids = createdRows.map((r) => r.entityId).filter((id): id is string => id !== null);
  let deletedCount = 0;
  if (ids.length > 0) {
    const result = await deleteRecords(entityType, ids);
    deletedCount = result.count;
  }

  await ctx.prisma.data_import_batch.update({
    where: { id: batchId },
    data: { status: 'ROLLED_BACK', updatedAt: Date.now() },
  });

  return json({ batchId, restoredCount, deletedCount });
});
