import { z } from 'zod';
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { suggestFormSchemaService } from '@/server/services/form-schema-suggest.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const bodySchema = z.object({ text: z.string().min(1).max(20000), language: z.string().max(10).optional() }).strict();

export const POST = withAuth(async ({ req, ctx }) => {
  const raw = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });
  const { text, language } = bodySchema.parse(raw);
  return json(await suggestFormSchemaService(ctx, text, language));
});
