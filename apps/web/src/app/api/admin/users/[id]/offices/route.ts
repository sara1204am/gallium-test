import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { addOfficeSchema } from '@/server/http/schemas/admin-user';
import { assignOfficeService } from '@/server/services/admin-user.service';

export const POST = withAuth<{ id: string }>(async ({ req, ctx, params }) => {
  const body = await req.json().catch(() => null);
  const parsed = addOfficeSchema.safeParse(body);
  if (!parsed.success) return error(400, 'invalid', parsed.error.flatten());

  const updated = await assignOfficeService(ctx, params.id, parsed.data.officeId);
  return json(updated, 201);
});
