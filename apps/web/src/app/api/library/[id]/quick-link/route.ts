// POST   /api/library/[id]/quick-link  — enable public sharing (generates UUID token)
// DELETE /api/library/[id]/quick-link  — revoke public sharing (clears token)
//
// Both endpoints require staff auth + CSRF + library:write permission.
// The resulting public URL is: GET /library/ql/[token] (no auth required).
import { NextResponse } from 'next/server';
import { json } from '@/server/http/response';
import { withAuth } from '@/server/http/with-auth';
import { enableQuickLink, disableQuickLink } from '@/server/services/library.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth<{ id: string }>(async ({ ctx, claims, params }) => {
  const result = await enableQuickLink(ctx, claims.roles, params.id);
  return json(result);
});

export const DELETE = withAuth<{ id: string }>(async ({ ctx, claims, params }) => {
  await disableQuickLink(ctx, claims.roles, params.id);
  return new NextResponse(null, { status: 204 });
});
