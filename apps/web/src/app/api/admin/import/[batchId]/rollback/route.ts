import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ForbiddenError, NotFoundError } from '@/server/http/errors';
import { prisma } from '@/server/prisma';
import { deleteRecords } from '@/server/services/data-import-registry.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth<{ batchId: string }>(async ({ claims, params }) => {
  const { batchId } = params;
  if (!claims.roles.includes('super_admin')) throw new ForbiddenError();

  const batch = await prisma.data_import_batch.findUnique({
    where: { id: batchId },
    include: {
      rows: {
        where: {
          status: 'DONE',
          entityId: { not: null },
          operation: 'CREATE',
        },
      },
    },
  });
  if (!batch) throw new NotFoundError();
  if (batch.userId !== claims.sub) throw new ForbiddenError();

  const importedEntityIds = batch.rows.map((r) => r.entityId!).filter(Boolean);

  let deletedCount = 0;
  if (importedEntityIds.length > 0) {
    const result = await deleteRecords(batch.entityType, importedEntityIds);
    deletedCount = result.count;
  }

  await prisma.data_import_batch.update({
    where: { id: batchId },
    data: { status: 'ROLLED_BACK', updatedAt: Date.now() },
  });

  return json({ batchId, deletedCount });
});
