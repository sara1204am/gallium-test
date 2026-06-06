import { z } from 'zod';
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError, ForbiddenError, NotFoundError, ConflictError } from '@/server/http/errors';
import { enforce } from '@/server/auth/acl';
import { dataImportExecuteQueue } from '@/server/queues/data-import-execute.queue';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const confirmSchema = z.object({
  mapping: z.record(z.string(), z.string()),
  upsertKey: z.string().max(50).optional(),
  childMapping: z.record(z.string(), z.string()).optional(),
  duplicateStrategy: z.enum(['skip', 'overwrite', 'merge', 'error']).optional(),
});

export const POST = withAuth<{ batchId: string }>(async ({ req, ctx, claims, params }) => {
  const { batchId } = params;

  const batch = await ctx.prisma.data_import_batch.findUnique({ where: { id: batchId } });
  if (!batch) throw new NotFoundError('batch_not_found');
  if (batch.userId !== claims.sub) throw new ForbiddenError('not_owner');

  if (!(await enforce(claims.roles, `data_import:${batch.entityType}`, 'write'))) {
    throw new ForbiddenError('data_import_write_denied');
  }

  if (batch.status !== 'MAPPING' && batch.status !== 'VALIDATED') {
    throw new ConflictError('batch_not_confirmable');
  }

  const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
  const input = confirmSchema.parse(raw);

  await ctx.prisma.data_import_batch.update({
    where: { id: batchId },
    data: {
      mapping: input.mapping,
      upsertKey: input.upsertKey ?? null,
      status: 'QUEUED',
      duplicateStrategy: input.duplicateStrategy ?? batch.duplicateStrategy,
      updatedAt: Date.now(),
    },
  });

  const job = await dataImportExecuteQueue.add('execute', { batchId, userId: claims.sub });

  await ctx.prisma.data_import_batch.update({
    where: { id: batchId },
    data: { jobId: job.id, updatedAt: Date.now() },
  });

  return json({ batchId, jobId: job.id, status: 'QUEUED' }, 202);
});
