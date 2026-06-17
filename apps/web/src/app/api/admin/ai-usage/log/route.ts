import { z } from 'zod';
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { aiUsageLogService } from '@/server/services/ai-usage.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const querySchema = z.object({ cursor: z.string().optional(), limit: z.coerce.number().int().min(1).max(200).default(50) });

export const GET = withAuth(async ({ req, ctx }) => {
  const { cursor, limit } = querySchema.parse(Object.fromEntries(req.nextUrl.searchParams));
  return json(await aiUsageLogService(ctx, cursor, limit));
});
