import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { anonymizerDetectSchema } from '@/server/http/schemas/anonymizer';
import { detectAiService } from '@/server/services/anonymizer.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth(async ({ req, ctx }) => {
  const raw = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });
  const { entityType, fieldNames } = anonymizerDetectSchema.parse(raw);
  return json(await detectAiService(ctx, entityType, fieldNames));
});
