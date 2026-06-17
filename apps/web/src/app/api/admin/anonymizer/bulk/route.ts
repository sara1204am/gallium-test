import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { anonymizerBulkSchema, anonymizerBulkCandidatesQuerySchema } from '@/server/http/schemas/anonymizer';
import { enqueueBulkService, listBulkCandidatesService } from '@/server/services/anonymizer.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth(async ({ req, ctx }) => {
  const { entityType } = anonymizerBulkCandidatesQuerySchema.parse(Object.fromEntries(req.nextUrl.searchParams));
  return json({ items: await listBulkCandidatesService(ctx, entityType) });
});

export const POST = withAuth(async ({ req, ctx }) => {
  const raw = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });
  const input = anonymizerBulkSchema.parse(raw);
  return json(await enqueueBulkService(ctx, input), 202);
});
