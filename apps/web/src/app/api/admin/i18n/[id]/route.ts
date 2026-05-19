import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { translationUpdateSchema } from '@/server/http/schemas/i18n';
import { updateTranslationService, deleteTranslationService } from '@/server/services/translation.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const PUT = withAuth<{ id: string }>(async ({ req, ctx, claims, params }) => {
  const { id } = params;
  const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
  const { value } = translationUpdateSchema.parse(raw);
  const result = await updateTranslationService(ctx, claims.roles, id, value);
  return json(result);
});

export const DELETE = withAuth<{ id: string }>(async ({ ctx, claims, params }) => {
  const { id } = params;
  const result = await deleteTranslationService(ctx, claims.roles, id);
  return json(result);
});
