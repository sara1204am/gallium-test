/**
 * POST /api/translations/versions/publish — promote DRAFT → PUBLISHED.
 *
 * Side effects (inside one transaction except the enqueue):
 *   - new `translation_version` row with full snapshot + diff summary
 *   - all DRAFT values promoted to PUBLISHED
 *   - PUBLISH `translation_change` row tying to the new version
 *   - VERSION_PUBLISHED notification
 *   - BullMQ `post-publish-sync` enqueued so the worker writes messages/*.json
 */
import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { VersionsService } from '@/server/services/translations/versions.service';
import { PublishBody } from '@/server/http/schemas/translations';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth(
  async ({ req, ctx }) => {
    const body = (await req.json().catch(() => null)) as unknown;
    const parsed = PublishBody.safeParse(body ?? {});
    if (!parsed.success) return error(400, 'invalid_body', parsed.error.flatten());
    const version = await new VersionsService(ctx).publish(parsed.data);
    return json(version, 201);
  },
  { roles: ['admin', 'developer'] },
);
