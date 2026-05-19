import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { alertListQuerySchema, alertCreateSchema } from '@/server/http/schemas/alert';
import { listAlertsService, createAlertService } from '@/server/services/alert.service';

export const GET = withAuth(async ({ req, ctx }) => {
  const { searchParams } = new URL(req.url);
  const query = alertListQuerySchema.safeParse(Object.fromEntries(searchParams));
  if (!query.success) return error(400, 'invalid', query.error.flatten());
  return json(await listAlertsService(ctx, query.data));
});

export const POST = withAuth(async ({ req, ctx }) => {
  const body = await req.json().catch(() => null);
  const parsed = alertCreateSchema.safeParse(body);
  if (!parsed.success) return error(400, 'invalid', parsed.error.flatten());
  return json(await createAlertService(ctx, parsed.data), 201);
});
