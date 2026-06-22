import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { scaleOptionUpdateSchema } from '@/server/http/schemas/outcome';
import {
  updateScaleOptionService,
  deleteScaleOptionService,
} from '@/server/services/outcome.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const PUT = withAuth<{ id: string; optionId: string }>(async ({ req, ctx, params }) => {
  const raw = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });
  const input = scaleOptionUpdateSchema.parse(raw);
  return json(await updateScaleOptionService(ctx, params.id, params.optionId, input));
});

export const DELETE = withAuth<{ id: string; optionId: string }>(async ({ ctx, params }) => {
  await deleteScaleOptionService(ctx, params.id, params.optionId);
  return json({ ok: true });
});
