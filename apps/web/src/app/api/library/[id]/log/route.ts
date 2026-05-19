import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { withAuth } from '@/server/http/with-auth';
import { libraryLogSchema } from '@/server/http/schemas/library';
import { logViewService } from '@/server/services/library.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth<{ id: string }>(async ({ req, ctx, claims, params }) => {
  const raw = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });
  const { actionType } = libraryLogSchema.parse(raw);
  await logViewService(ctx, claims.roles, params.id, actionType);
  return json({ ok: true });
});
