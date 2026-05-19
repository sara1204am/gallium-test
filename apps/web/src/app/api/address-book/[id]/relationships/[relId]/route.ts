import { NextResponse } from 'next/server';
import { withAuth } from '@/server/http/with-auth';
import { removeRelationship } from '@/server/services/address-book.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const DELETE = withAuth<{ id: string; relId: string }>(async ({ ctx, claims, params }) => {
  const { relId } = params;
  await removeRelationship(ctx, claims.roles, relId);
  return new NextResponse(null, { status: 204 });
});
