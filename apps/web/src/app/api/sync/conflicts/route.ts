import { json } from '@/server/http/response';
import { withAuth } from '@/server/http/with-auth';
import { listConflictsService } from '@/server/services/sync.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// GET /api/sync/conflicts — unresolved conflicts surfaced for the authed user.
export const GET = withAuth(async ({ ctx, claims }) => {
  const items = await listConflictsService(ctx, claims.sub);
  return json({ items });
}, { csrf: false });
