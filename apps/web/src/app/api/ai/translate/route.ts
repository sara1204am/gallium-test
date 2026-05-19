import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { translateInputSchema } from '@/server/http/schemas/ai';
import { translateStrings } from '@/server/services/ai.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth(async ({ req, ctx, claims }) => {
  const raw = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });
  const input = translateInputSchema.parse(raw);

  const result = await translateStrings(ctx, claims.roles, input);
  return json(result);
});
