import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { translationUpsertSchema } from '@/server/http/schemas/i18n';
import { listTranslationsService, upsertTranslationService } from '@/server/services/translation.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const DEFAULT_LIMIT = 100;
const MAX_LIMIT = 500;

export const GET = withAuth(async ({ req, ctx, claims }) => {
  const search = req.nextUrl.searchParams;
  const module = search.get('module') ?? undefined;
  const lang = search.get('lang') ?? undefined;
  const limit = Math.min(MAX_LIMIT, Math.max(1, Number(search.get('limit') ?? DEFAULT_LIMIT)));
  const offset = Math.max(0, Number(search.get('offset') ?? 0));

  const result = await listTranslationsService(ctx, claims.roles, { module, lang, limit, offset });
  return json(result);
});

export const POST = withAuth(async ({ req, ctx, claims }) => {
  const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
  const input = translationUpsertSchema.parse(raw);
  const result = await upsertTranslationService(ctx, claims.roles, input);
  return json(result);
});
