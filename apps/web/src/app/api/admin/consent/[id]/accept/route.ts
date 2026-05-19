import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { acceptanceCreateSchema } from '@/server/http/schemas/consent';
import { recordAcceptanceService } from '@/server/services/consent.service';

export const POST = withAuth<{ id: string }>(async ({ req, ctx, params }) => {
  const { id } = params;
  const body = await req.json().catch(() => null);
  const parsed = acceptanceCreateSchema.safeParse(body);
  if (!parsed.success) return error(400, 'invalid', parsed.error.flatten());
  return json(await recordAcceptanceService(ctx, id, parsed.data), 201);
});
