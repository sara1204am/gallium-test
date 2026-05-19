import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { themeUpsertSchema } from '@/server/http/schemas/theme';
import { getTheme, upsertThemeService } from '@/server/services/theme.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth(async ({ req, ctx }) => {
  const officeId = req.nextUrl.searchParams.get('officeId') ?? null;
  const theme = await getTheme(ctx, officeId);
  return json(theme ?? null);
});

export const PUT = withAuth(async ({ req, ctx, claims }) => {
  const officeId = req.nextUrl.searchParams.get('officeId') ?? null;
  const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
  const input = themeUpsertSchema.parse(raw);
  const theme = await upsertThemeService(ctx, claims.roles, officeId, claims.sub, input);
  return json(theme);
});
