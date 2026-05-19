// GET /api/admin/schema-studio/[id] — fetch one draft (full diff payload).
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { getDraft } from '@/server/services/schema-studio.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth<{ id: string }>(async ({ ctx, claims, params }) => {
  return json(await getDraft(ctx, claims.roles, params.id));
}, { csrf: false });
