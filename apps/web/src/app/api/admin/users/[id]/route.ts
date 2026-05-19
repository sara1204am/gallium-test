import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { userUpdateSchema } from '@/server/http/schemas/admin-user';
import {
  getUserService,
  updateUserService,
  deactivateUserService,
} from '@/server/services/admin-user.service';

export const GET = withAuth<{ id: string }>(async ({ ctx, params }) => {
  const user = await getUserService(ctx, params.id);
  return json(user);
}, { csrf: false });

export const PUT = withAuth<{ id: string }>(async ({ req, ctx, params }) => {
  const body = await req.json().catch(() => null);
  const parsed = userUpdateSchema.safeParse(body);
  if (!parsed.success) return error(400, 'invalid', parsed.error.flatten());

  const updated = await updateUserService(ctx, params.id, parsed.data);
  return json(updated);
});

export const DELETE = withAuth<{ id: string }>(async ({ ctx, params }) => {
  await deactivateUserService(ctx, params.id);
  return json({ ok: true });
});
