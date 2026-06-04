import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { alertEditSchema } from '@/server/http/schemas/alert';
import {
  getAlertService,
  updateAlertService,
  deleteAlertService,
} from '@/server/services/alert.service';
import { requireAlertPermission } from '../_helpers';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Params = { id: string };

export const GET = withAuth<Params>(async ({ ctx, claims, params }) => {
  await requireAlertPermission(claims.roles, 'read');
  return json(await getAlertService(ctx, params.id));
}, { csrf: false });

export const PATCH = withAuth<Params>(async ({ req, ctx, claims, params }) => {
  await requireAlertPermission(claims.roles, 'write');
  const body = await req.json().catch(() => null);
  const parsed = alertEditSchema.safeParse(body);
  if (!parsed.success) return error(400, 'invalid', parsed.error.flatten());
  return json(await updateAlertService(ctx, params.id, parsed.data));
});

export const DELETE = withAuth<Params>(async ({ ctx, claims, params }) => {
  await requireAlertPermission(claims.roles, 'write');
  return json(await deleteAlertService(ctx, params.id));
});
