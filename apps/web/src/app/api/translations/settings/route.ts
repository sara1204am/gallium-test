/**
 * GET   /api/translations/settings — read the singleton settings row.
 * PATCH /api/translations/settings — partial update (AI context, model, preview).
 */
import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { SettingsService } from '@/server/services/translations/settings.service';
import { UpdateSettingsBody } from '@/server/http/schemas/translations';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth(
  async ({ ctx }) => {
    const settings = await new SettingsService(ctx).get();
    return json(settings);
  },
  { roles: ['admin', 'developer'], csrf: false },
);

export const PATCH = withAuth(
  async ({ req, ctx }) => {
    const body = (await req.json().catch(() => null)) as unknown;
    const parsed = UpdateSettingsBody.safeParse(body);
    if (!parsed.success) return error(400, 'invalid_body', parsed.error.flatten());
    const updated = await new SettingsService(ctx).update(parsed.data);
    return json(updated);
  },
  { roles: ['admin', 'developer'] },
);
