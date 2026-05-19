import { changePasswordSchema } from '@/server/http/schemas/user';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { withAuth } from '@/server/http/with-auth';
import { changePassword } from '@/server/services/user-profile.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth(async ({ req, ctx, claims }) => {
  const raw = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });
  const { currentPassword, newPassword } = changePasswordSchema.parse(raw);
  await changePassword(ctx, claims.sub, currentPassword, newPassword);
  return json({ ok: true });
});
