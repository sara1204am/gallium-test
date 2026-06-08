import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { withAuth } from '@/server/http/with-auth';
import { writeAudit } from '@/server/http/audit';
import { deletePasskeySchema } from '@/server/http/schemas/user';
import { deletePasskeyForUser } from '@/server/services/passkey.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// DELETE /api/auth/passkey/:id — remove a single passkey owned by the user.
// Security-sensitive: re-authenticates with the current password (enforced in
// the service when the account has one). CSRF is enforced by withAuth.
export const DELETE = withAuth<{ id: string }>(async ({ req, ctx, claims, params }) => {
  const { id } = params;
  const raw = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });
  const { currentPassword } = deletePasskeySchema.parse(raw);

  await deletePasskeyForUser(ctx, claims.sub, id, currentPassword);

  await writeAudit(ctx, {
    logType: 'passkey.delete',
    userId: claims.sub,
    ip: ctx.ip,
  });

  return json({ ok: true });
});
