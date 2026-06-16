import { json } from '@/server/http/response';
import { withPortalAuth } from '@/server/http/with-portal-auth';
import { clearPortalCookies } from '@/server/auth/portal-cookies';
import { revokeSessionByFamilyId } from '@/server/repositories/session.repository';
import { prisma } from '@/server/prisma';
import { logger } from '@/server/logger';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Authenticated — clear the portal session cookies (spec §3.1.9) AND mark
// the matching `session` row revoked (AUTH-005). v1 tokens without a
// `familyId` claim silently fall through to cookie-clear only.
export const POST = withPortalAuth(async ({ claims }) => {
  if (claims.familyId) {
    try {
      await revokeSessionByFamilyId(prisma, claims.familyId, 'logout');
    } catch (err) {
      // Cookie clear MUST succeed even if the DB write fails (we still
      // need to wipe the local session); the log line is enough.
      logger.warn({ err, familyId: claims.familyId }, 'portal/logout: session revoke failed');
    }
  }
  const res = json({ ok: true });
  for (const cookie of clearPortalCookies()) {
    res.cookies.set(cookie);
  }
  return res;
});
