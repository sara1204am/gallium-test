/**
 * GET /api/translations/docs — returns the internal MDX docs for the
 * Translation Manager sidebar. The DocsSidebar in the admin module fetches
 * this on open and renders each entry as a markdown body.
 *
 * The endpoint is admin-gated because the docs reference internal table
 * names, env vars, and worker job ids — not surfaced to end users.
 */
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { listTranslationDocs } from '@/server/services/translations/docs.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth(
  async () => {
    const docs = await listTranslationDocs();
    return json({ docs });
  },
  { roles: ['admin', 'developer'] },
);
