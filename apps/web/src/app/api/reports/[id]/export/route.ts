import { z } from 'zod';
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { consumeRateLimit } from '@/server/http/rate-limit';
import { getActiveTemplate } from '@/server/services/report-runner.service';
import { reportQueue } from '@/server/queues/report.queue';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const bodySchema = z
  .object({ format: z.enum(['csv', 'xlsx']) })
  .and(z.record(z.unknown()))
  .transform(({ format, ...rest }) => ({ format: format as 'csv' | 'xlsx', rawParams: rest }));

export const POST = withAuth<{ id: string }>(async ({ req, ctx, claims, params }) => {
  await consumeRateLimit(ctx.redis, { name: 'report-exec', points: 10, duration: 60 }, claims.sub);

  const { id } = params;
  const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
  const { format, rawParams } = bodySchema.parse(raw);

  const row = await getActiveTemplate(ctx, id);
  const safeName = row.name.replace(/[^a-z0-9]/gi, '_').toLowerCase();
  const job = await reportQueue.add('export', {
    templateId: id,
    queryKey: row.queryKey,
    rawParams,
    format,
    userId: claims.sub,
  });

  return json({ jobId: job.id, filename: `${safeName}.${format}` }, 202);
});
