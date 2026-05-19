import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { translationUpsertSchema } from '@/server/http/schemas/consent';
import { addTranslationService } from '@/server/services/consent.service';

export const POST = withAuth<{ id: string }>(async ({ req, ctx, params }) => {
  const { id } = params;
  const body = await req.json().catch(() => null);
  const parsed = translationUpsertSchema.safeParse(body);
  if (!parsed.success) return error(400, 'invalid', parsed.error.flatten());
  return json(await addTranslationService(ctx, id, parsed.data), 201);
});
