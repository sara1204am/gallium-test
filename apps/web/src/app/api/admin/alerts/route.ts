import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { alertListQuerySchema, alertCreateSchema } from '@/server/http/schemas/alert';
import { listAlertsService, createAlertService } from '@/server/services/alert.service';
import { requireAlertPermission } from './_helpers';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth(async ({ req, ctx, claims }) => {
  await requireAlertPermission(claims.roles, 'read');
  const url = new URL(req.url);
  const parsed = alertListQuerySchema.safeParse(Object.fromEntries(url.searchParams.entries()));
  if (!parsed.success) return error(400, 'invalid', parsed.error.flatten());
  return json(await listAlertsService(ctx, parsed.data));
}, { csrf: false });

export const POST = withAuth(async ({ req, ctx, claims }) => {
  await requireAlertPermission(claims.roles, 'write');
  const body = await req.json().catch(() => null);
  const parsed = alertCreateSchema.safeParse(body);
  if (!parsed.success) return error(400, 'invalid', parsed.error.flatten());
  return json(await createAlertService(ctx, parsed.data, claims.sub), 201);
});
