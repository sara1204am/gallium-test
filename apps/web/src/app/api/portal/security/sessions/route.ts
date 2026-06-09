import { json } from '@/server/http/response';
import { withPortalAuth } from '@/server/http/with-portal-auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// GET /api/portal/security/sessions — placeholder (Phase 7 will wire real data).
export const GET = withPortalAuth(async () => {
  // TODO Phase 7: list active portal sessions from a portal_session table.
  return json({ sessions: [] });
}, { csrf: false });
