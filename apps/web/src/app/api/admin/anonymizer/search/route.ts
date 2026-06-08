import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { anonymizerSearchQuerySchema } from '@/server/http/schemas/anonymizer';
import { searchService } from '@/server/services/anonymizer.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth(async ({ req, ctx }) => {
  const { entityType, q } = anonymizerSearchQuerySchema.parse(Object.fromEntries(req.nextUrl.searchParams));
  return json({ items: await searchService(ctx, entityType, q) });
});
