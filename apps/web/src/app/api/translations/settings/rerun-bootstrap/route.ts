/**
 * POST /api/translations/settings/rerun-bootstrap
 *
 * Resets the translation DB and re-imports the first version from
 * `apps/web/messages/*.json`, then announces it (cache clear + broadcast +
 * per-user notifications) exactly like a publish. Admins-only.
 */
import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { runBootstrap } from '@/server/services/translations/bootstrap.service';
import { announceCatalogChange } from '@/server/services/translations/versions.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth(
  async ({ ctx }) => {
    try {
      const out = await runBootstrap(ctx.prisma, {
        reset: true,
        userId: ctx.user?.id ?? 'system',
      });
      // Treat the fresh bootstrap version like a publish: clear the i18n cache,
      // broadcast `translations:published`, and notify every user.
      await announceCatalogChange(ctx, out.versionId);
      return json(out);
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'rerun_bootstrap_failed';
      return error(500, msg);
    }
  },
  { roles: ['admin', 'developer'] },
);
