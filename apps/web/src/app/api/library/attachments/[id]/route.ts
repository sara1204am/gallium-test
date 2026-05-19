import { NextResponse } from 'next/server';
import { withAuth } from '@/server/http/with-auth';
import { detachLibraryItem } from '@/server/services/library.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const DELETE = withAuth<{ id: string }>(async ({ ctx, claims, params }) => {
  await detachLibraryItem(ctx, claims.roles, params.id);
  return new NextResponse(null, { status: 204 });
});
