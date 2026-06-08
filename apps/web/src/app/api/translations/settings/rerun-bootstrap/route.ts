/**
 * POST /api/translations/settings/rerun-bootstrap
 *
 * Wipes existing translation data and re-imports from `apps/web/messages/*.json`.
 * Admins-only. Triggered from the Settings page.
 */
import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { runBootstrap } from '@/server/services/translations/bootstrap.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth(
  async ({ ctx }) => {
    try {
      const out = await runBootstrap(ctx.prisma, {
        reset: true,
        userId: ctx.user?.id ?? 'system',
      });
      return json(out);
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'rerun_bootstrap_failed';
      return error(500, msg);
    }
  },
  { roles: ['admin', 'developer'] },
);
