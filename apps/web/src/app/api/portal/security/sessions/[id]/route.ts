import { NextResponse } from 'next/server';
import { withPortalAuth } from '@/server/http/with-portal-auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// DELETE /api/portal/security/sessions/[id] — placeholder (Phase 7).
export const DELETE = withPortalAuth<{ id: string }>(async () => {
  // TODO Phase 7: revoke session by id, scoped to this beneficiary.
  return new NextResponse(null, { status: 204 });
});
