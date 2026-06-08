import { Prisma } from '@prisma/client';
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ForbiddenError, NotFoundError, ConflictError } from '@/server/http/errors';
import { enforce } from '@/server/auth/acl';
import { dataImportValidateQueue } from '@/server/queues/data-import-validate.queue';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth<{ batchId: string }>(async ({ ctx, claims, params }) => {
  const { batchId } = params;

  const batch = await ctx.prisma.data_import_batch.findUnique({ where: { id: batchId } });
  if (!batch) throw new NotFoundError('batch_not_found');
  if (batch.userId !== claims.sub) throw new ForbiddenError('not_owner');

  if (!(await enforce(claims.roles, `data_import:${batch.entityType}`, 'write'))) {
    throw new ForbiddenError('data_import_write_denied');
  }

  if (batch.status !== 'MAPPING' && batch.status !== 'QUEUED' && batch.validationStatus === 'VALIDATED') {
    throw new ConflictError('already_validated');
  }

  const job = await dataImportValidateQueue.add('validate', { batchId, userId: claims.sub });

  await ctx.prisma.data_import_batch.update({
    where: { id: batchId },
    data: { validationStatus: 'PENDING', validationErrors: Prisma.JsonNull, updatedAt: Date.now() },
  });

  return json({ batchId, jobId: job.id, status: 'VALIDATING' }, 202);
});
