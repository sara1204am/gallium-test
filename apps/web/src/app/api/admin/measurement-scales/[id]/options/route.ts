import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { scaleOptionCreateSchema } from '@/server/http/schemas/outcome';
import { createScaleOptionService } from '@/server/services/outcome.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth<{ id: string }>(async ({ req, ctx, params }) => {
  const raw = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });
  const input = scaleOptionCreateSchema.parse(raw);
  return json(await createScaleOptionService(ctx, params.id, input), 201);
});
