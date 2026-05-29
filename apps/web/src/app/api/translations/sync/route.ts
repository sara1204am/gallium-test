/**
 * POST /api/translations/sync — reload from `apps/web/messages/*.json`.
 *
 * Non-destructive merge per requisitos §3.2: new keys → DRAFT; manually-edited
 * values are preserved; missing keys are flagged as orphaned.
 */
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { SyncService } from '@/server/services/translations/sync.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth(
  async ({ ctx }) => {
    const summary = await new SyncService(ctx).reloadFromSource();
    return json(summary);
  },
  { roles: ['admin', 'developer'] },
);
