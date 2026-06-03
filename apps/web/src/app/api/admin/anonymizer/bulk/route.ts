import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { anonymizerBulkSchema } from '@/server/http/schemas/anonymizer';
import { enqueueBulkService, listBulkCandidatesService } from '@/server/services/anonymizer.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth(async ({ ctx }) => {
  return json({ items: await listBulkCandidatesService(ctx) });
});

export const POST = withAuth(async ({ req, ctx }) => {
  const raw = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });
  const input = anonymizerBulkSchema.parse(raw);
  return json(await enqueueBulkService(ctx, input), 202);
});
