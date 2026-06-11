import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { withAuth } from '@/server/http/with-auth';
import { reorderSchema } from '@/server/http/schemas/dashboard';
import { reorderDashboards } from '@/server/services/dashboard.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// POST /api/dashboards/reorder — persist the new dashboard order (sortOrder by
// array index, ownership-scoped).
export const POST = withAuth(async ({ req, ctx, claims }) => {
  const raw = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });
  const { orderedIds } = reorderSchema.parse(raw);
  const result = await reorderDashboards(ctx, claims.sub, orderedIds);
  return json(result);
});
