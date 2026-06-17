/**
 * GET /api/translations/published-version — highest version whose
 * messages/*.json are on disk (PUBLISHED + sync COMPLETED), or 0.
 *
 * Open to ANY authenticated user (no role gate): every dashboard client uses
 * it to detect "new translations published" on (re)connect and prompt a reload.
 */
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { VersionsService } from '@/server/services/translations/versions.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth(async ({ ctx }) => {
  const version = await new VersionsService(ctx).latestPublishedVersion();
  return json({ version });
});
