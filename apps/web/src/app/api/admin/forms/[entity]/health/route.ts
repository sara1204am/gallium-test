// GET /api/admin/forms/[entity]/health
// Drift alerts + per-field health for the field health dashboard.
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { getFormFieldHealth } from '@/server/services/form-builder.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth<{ entity: string }>(async ({ ctx, claims, params }) => {
  const result = await getFormFieldHealth(ctx, claims.roles, params.entity);
  return json(result);
}, { csrf: false });
