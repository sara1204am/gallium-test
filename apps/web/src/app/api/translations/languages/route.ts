/**
 * GET  /api/translations/languages — list with coverage stats
 * POST /api/translations/languages — add a language + bulk-create empty drafts
 */
import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { LanguagesService } from '@/server/services/translations/languages.service';
import { AddLanguageBody } from '@/server/http/schemas/translations';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth(
  async ({ ctx }) => {
    const items = await new LanguagesService(ctx).coverageByLanguage();
    return json({ languages: items });
  },
  { roles: ['admin', 'developer'] },
);

export const POST = withAuth(
  async ({ req, ctx }) => {
    const body = (await req.json().catch(() => null)) as unknown;
    const parsed = AddLanguageBody.safeParse(body);
    if (!parsed.success) return error(400, 'invalid_body', parsed.error.flatten());
    const created = await new LanguagesService(ctx).add(parsed.data);
    return json(created, 201);
  },
  { roles: ['admin', 'developer'] },
);
