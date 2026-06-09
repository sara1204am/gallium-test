import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import {
  deleteTranslationService,
  setDefaultTranslationService,
} from '@/server/services/consent.service';

// PATCH = make this translation the agreement's default language.
export const PATCH = withAuth<{ id: string; translationId: string }>(async ({ ctx, params }) => {
  const { id, translationId } = params;
  return json(await setDefaultTranslationService(ctx, id, translationId));
});

export const DELETE = withAuth<{ id: string; translationId: string }>(async ({ ctx, params }) => {
  const { id, translationId } = params;
  await deleteTranslationService(ctx, id, translationId);
  return json({ ok: true });
});
