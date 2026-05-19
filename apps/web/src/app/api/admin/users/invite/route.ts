import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { inviteSchema } from '@/server/http/schemas/admin-user';
import { sendInvitationService } from '@/server/services/invite.service';

export const POST = withAuth(async ({ req, ctx }) => {
  const body = await req.json().catch(() => null);
  const parsed = inviteSchema.safeParse(body);
  if (!parsed.success) return error(400, 'invalid', parsed.error.flatten());

  await sendInvitationService(ctx, parsed.data);
  return json({ ok: true }, 201);
});
