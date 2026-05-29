import { json } from '@/server/http/response';
import { withAuth } from '@/server/http/with-auth';
import { getStats } from '@/server/services/library.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth<{ id: string }>(async ({ ctx, claims, params }) => {
  return json(await getStats(ctx, claims.roles, params.id));
}, { csrf: false });
