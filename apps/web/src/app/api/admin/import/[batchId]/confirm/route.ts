import { z } from 'zod';
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError, ForbiddenError, NotFoundError } from '@/server/http/errors';
import { prisma } from '@/server/prisma';
import { dataImportQueue } from '@/server/queues/data-import.queue';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const confirmSchema = z.object({
  mapping: z.record(z.string(), z.string()),
  upsertKey: z.string().optional(),
});

export const POST = withAuth<{ batchId: string }>(async ({ req, claims, params }) => {
  const { batchId } = params;
  if (!claims.roles.includes('super_admin') && !claims.roles.includes('admin')) throw new ForbiddenError();

  const batch = await prisma.data_import_batch.findUnique({ where: { id: batchId } });
  if (!batch) throw new NotFoundError();
  if (batch.userId !== claims.sub) throw new ForbiddenError();
  if (batch.status !== 'MAPPING') {
    return json({ error: { code: 'batch_already_confirmed' } }, 409);
  }

  const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
  const { mapping, upsertKey } = confirmSchema.parse(raw);

  const storedMapping = upsertKey
    ? { ...mapping, _upsertKey: upsertKey }
    : mapping;

  await prisma.data_import_batch.update({
    where: { id: batchId },
    data: { mapping: storedMapping, status: 'QUEUED', updatedAt: Date.now() },
  });

  const job = await dataImportQueue.add('import', { batchId, userId: claims.sub });

  await prisma.data_import_batch.update({
    where: { id: batchId },
    data: { jobId: job.id, updatedAt: Date.now() },
  });

  return json({ batchId, jobId: job.id, status: 'QUEUED' }, 202);
});
