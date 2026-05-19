import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { catalogTranslateSchema } from '@/server/http/schemas/catalog';
import { catalogTranslateField } from '@/server/services/catalog-ai.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth(async ({ req, ctx }) => {
  const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
  const input = catalogTranslateSchema.parse(raw);

  const translations = await catalogTranslateField(ctx, input);
  return json({ translations });
});
