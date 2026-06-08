import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { anonymizerLogsQuerySchema, anonymizerJobSchema } from '@/server/http/schemas/anonymizer';
import { listLogsService, enqueueJobService } from '@/server/services/anonymizer.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth(async ({ req, ctx }) => {
  const query = anonymizerLogsQuerySchema.parse(Object.fromEntries(req.nextUrl.searchParams));
  return json(await listLogsService(ctx, query));
});

export const POST = withAuth(async ({ req, ctx }) => {
  const raw = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });
  const input = anonymizerJobSchema.parse(raw);
  return json(await enqueueJobService(ctx, input), 202);
});
