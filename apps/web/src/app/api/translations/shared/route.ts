/**
 * GET /api/translations/shared — list groups with their member keys.
 *
 * Powers the Shared screen (Screen 6) — Accordion of groups + the keys
 * each one owns. The service returns the raw Prisma rows including each
 * group's keys with their values; the client maps to the UI shape.
 */
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { SharedService } from '@/server/services/translations/shared.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth(
  async ({ ctx }) => {
    const groups = await new SharedService(ctx).listGroups();
    return json({ groups });
  },
  { roles: ['admin', 'developer'] },
);
