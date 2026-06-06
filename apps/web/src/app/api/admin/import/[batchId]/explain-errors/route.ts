import { Prisma } from '@prisma/client';
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ForbiddenError, NotFoundError } from '@/server/http/errors';
import { enforce } from '@/server/auth/acl';
import { discoverEntityFields } from '@/server/services/data-import-autodiscovery.service';
import { explainErrors } from '@/server/services/data-import-ai-error-explainer.service';
import type { DataImportRowError } from '@ga10/shared/schemas/import-registry';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_ERROR_SAMPLES = 50;

export const POST = withAuth<{ batchId: string }>(async ({ ctx, claims, params }) => {
  const { batchId } = params;

  const batch = await ctx.prisma.data_import_batch.findUnique({ where: { id: batchId } });
  if (!batch) throw new NotFoundError('batch_not_found');
  if (batch.userId !== claims.sub) throw new ForbiddenError('not_owner');

  if (!(await enforce(claims.roles, `data_import:${batch.entityType}`, 'write'))) {
    throw new ForbiddenError('data_import_write_denied');
  }

  const rows = await ctx.prisma.data_import_row.findMany({
    where: { batchId, fieldErrors: { not: Prisma.JsonNull } },
    select: { rowIndex: true, fieldErrors: true, rawData: true },
    take: MAX_ERROR_SAMPLES * 5,
  });

  const errors = rows
    .map((r) => ({
      rowIndex: r.rowIndex,
      fieldErrors: (r.fieldErrors as unknown as DataImportRowError[]) ?? [],
      rawRow: (r.rawData as Record<string, string>) ?? {},
    }))
    .filter((r) => r.fieldErrors.length > 0)
    .slice(0, MAX_ERROR_SAMPLES);

  const fields = discoverEntityFields(batch.entityType);
  const explanation = await explainErrors(ctx, { errors, fields });

  return json(explanation);
});
