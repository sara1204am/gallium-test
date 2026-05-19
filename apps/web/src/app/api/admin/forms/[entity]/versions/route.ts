// GET /api/admin/forms/[entity]/versions — list history snapshots.
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { listFormVersions } from '@/server/services/form-builder.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth<{ entity: string }>(async ({ ctx, claims, params }) => {
  const data = await listFormVersions(ctx, claims.roles, params.entity);
  return json({ versions: data });
}, { csrf: false });
