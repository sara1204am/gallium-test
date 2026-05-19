// GET /api/admin/marketplace/[id]/export — download a .ga10form JSON.
import { NextResponse } from 'next/server';
import { withAuth } from '@/server/http/with-auth';
import { exportListing } from '@/server/services/marketplace.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth<{ id: string }>(async ({ ctx, claims, params }) => {
  const payload = await exportListing(ctx, claims.roles, params.id);
  const filename = `${payload.form.slug}-v${payload.form.version}.ga10form`;
  return new NextResponse(JSON.stringify(payload, null, 2), {
    status: 200,
    headers: {
      'content-type': 'application/json',
      'content-disposition': `attachment; filename="${filename}"`,
    },
  });
}, { csrf: false });
