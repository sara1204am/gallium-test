import { NextResponse } from 'next/server';
import { withAuth } from '@/server/http/with-auth';
import { hardDeleteContactService } from '@/server/services/address-book.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const DELETE = withAuth<{ id: string }>(async ({ ctx, claims, params }) => {
  const { id } = params;
  await hardDeleteContactService(ctx, claims.roles, id);
  return new NextResponse(null, { status: 204 });
});
