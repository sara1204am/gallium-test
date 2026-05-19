// POST /api/admin/schema-studio/[id]/undo — reverse an applied draft.
// Removes the migration directory + the marked block in schema.prisma, then
// returns the rollback SQL for manual application to the dev DB.
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { undoDraft } from '@/server/services/schema-studio.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth<{ id: string }>(async ({ ctx, claims, params }) => {
  return json(await undoDraft(ctx, claims.roles, params.id));
});
