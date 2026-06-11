/**
 * GET /api/translations/ai/config
 *
 * Lightweight introspection endpoint: reports whether the AI provider key is
 * configured. Powers the `useAiConfigured()` client hook so the UI can disable
 * AI affordances up front instead of round-tripping into a 503.
 *
 * NOT an AI call — no model is invoked, so this is not gated behind the 503
 * guard (the whole point is to detect the unconfigured state).
 */
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { isAiConfigured } from '@/server/services/translations/ai/ai-client';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth(
  async () => {
    return json({ configured: isAiConfigured() });
  },
  { roles: ['admin', 'developer'], csrf: false },
);
