import { ROLES } from '@ga10/shared';
import { ValidationError } from '@/server/http/errors';
import { json } from '@/server/http/response';
import { withAuth } from '@/server/http/with-auth';
import { adminSetStatusSchema } from '@/server/http/schemas/portal';
import { adminSetStatus } from '@/server/services/person-account.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const PATCH = withAuth<{ id: string }>(async ({ req, ctx, params }) => {
  const raw = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });
  const input = adminSetStatusSchema.parse(raw);
  const account = await adminSetStatus(ctx, params.id, input.status);
  return json({ account });
}, { roles: [ROLES.ADMIN, ROLES.SUPER_ADMIN] });
