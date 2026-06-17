import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { checkAiUserRate } from '@/server/auth/rate-limit';
import { explainInputSchema } from '@/server/http/schemas/ai';
import { explainRecord } from '@/server/services/ai.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth(async ({ req, ctx, claims }) => {
  await checkAiUserRate(claims.sub);

  const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
  const input = explainInputSchema.parse(raw);

  const result = await explainRecord(ctx, claims.roles, input);
  return json(result);
});
