import { z } from 'zod';
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { consumeRateLimit } from '@/server/http/rate-limit';
import { getActiveTemplate } from '@/server/services/report-runner.service';
import { reportQueue } from '@/server/queues/report.queue';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const bodySchema = z.record(z.unknown()).default({});

export const POST = withAuth<{ id: string }>(async ({ req, ctx, claims, params }) => {
  await consumeRateLimit(ctx.redis, { name: 'report-exec', points: 10, duration: 60 }, claims.sub);

  const { id } = params;
  const raw = await req.json().catch(() => ({}));
  const rawParams = bodySchema.parse(raw);

  const row = await getActiveTemplate(ctx, id);

  const job = await reportQueue.add('render', {
    templateId: id,
    queryKey: row.queryKey,
    rawParams,
    format: 'html',
    userId: claims.sub,
  });

  return json({ jobId: job.id }, 202);
});
