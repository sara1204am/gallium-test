// POST /api/sync/conflicts/[id]/resolve — close a conflict and (for
// resolution=merged or accepted_proposed with a value) optionally enqueue
// a fresh op that writes the user's pick. We keep it minimal here: the
// route marks the conflict row resolved + returns the linked entity so
// the client can push a follow-up op via /api/sync/push.
import { ValidationError } from '@/server/http/errors';
import { json } from '@/server/http/response';
import { withAuth } from '@/server/http/with-auth';
import { resolveConflictSchema } from '@/server/http/schemas/sync';
import { resolveConflictService } from '@/server/services/sync-conflict.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth<{ id: string }>(async ({ req, ctx, claims, params }) => {
  const raw = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });
  const input = resolveConflictSchema.parse(raw);

  const { conflict, alreadyResolved } = await resolveConflictService(
    ctx,
    params.id,
    claims.sub,
    input.resolution,
  );

  if (alreadyResolved) {
    // Idempotent — re-resolving is fine, return current state.
    return json({ conflict });
  }

  return json({
    conflict,
    // The client should enqueue a fresh op via /api/sync/push with
    // `{ kind: 'update', fields: { [conflict.field]: input.value } }` when
    // resolution is `accepted_proposed` or `merged`.
    pushFollowup: input.resolution === 'accepted_proposed' || input.resolution === 'merged',
  });
});
