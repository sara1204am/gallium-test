// POST /api/admin/forms/[entity]/versions/[version] — rollback to a snapshot.
// The current state is itself snapshotted before being overwritten, so every
// rollback is reversible.
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { rollbackParamsSchema } from '@/server/http/schemas/form-builder';
import { rollbackForm } from '@/server/services/form-builder.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth<{ entity: string; version: string }>(async ({ ctx, claims, params }) => {
  const parsed = rollbackParamsSchema.parse({ version: params.version });
  const result = await rollbackForm(ctx, claims.roles, params.entity, parsed.version);
  return json(result);
});
