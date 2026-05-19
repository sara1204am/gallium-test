import { NextResponse } from 'next/server';
import { withAuth } from '@/server/http/with-auth';
import { deleteSavedSearchService } from '@/server/services/address-book.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const DELETE = withAuth<{ id: string }>(async ({ ctx, claims, params }) => {
  const { id } = params;
  await deleteSavedSearchService(ctx, claims.roles, id, claims.sub);
  return new NextResponse(null, { status: 204 });
});
