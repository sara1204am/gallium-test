import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { activityEventBatchSchema } from '@/server/http/schemas/docs-hours';
import { logBatchService } from '@/server/services/activity-event.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Sesión grupal: registra horas para N beneficiarios con un sessionId compartido.
export const POST = withAuth(async ({ req, ctx }) => {
  const raw = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });
  const input = activityEventBatchSchema.parse(raw);
  return json(await logBatchService(ctx, input), 201);
});
