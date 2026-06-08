import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { markReadService } from '@/server/services/alert.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Params = { id: string };

// Any authenticated user may mark an alert read for themselves — no alert:* needed.
export const POST = withAuth<Params>(async ({ ctx, claims, params }) => {
  return json(await markReadService(ctx, params.id, claims.sub));
});
