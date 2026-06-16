// AUTH-005: beneficiary self-service revoke of a single session.
// `id` in the path is the familyId. Ownership is verified server-side
// against `claims.beneficiaryId` (the verified JWT subject) inside the
// service — a mismatched familyId returns 404, not 403, to avoid
// leaking existence.
import { NextResponse } from 'next/server';
import { withPortalAuth } from '@/server/http/with-portal-auth';
import { json } from '@/server/http/response';
import { z } from 'zod';
import { revokeOwnSessionService } from '@/server/services/session.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const bodySchema = z.object({
  reason: z.string().min(1).max(50).default('user_revoked'),
});

export const DELETE = withPortalAuth<{ id: string }>(async ({ req, ctx, claims, params }) => {
  const raw = await req.json().catch(() => ({}));
  const input = bodySchema.parse(raw);
  const result = await revokeOwnSessionService(
    ctx,
    claims.beneficiaryId,
    params.id,
    input.reason,
  );
  if (!result.revokedSession) {
    // Idempotent: already-revoked → 204 (the user already had what they
    // wanted). Don't surface "session_not_found" via 404 since the route
    // handler is allowed to see the row (it just isn't theirs to touch).
    return new NextResponse(null, { status: 204 });
  }
  return json(result);
});
