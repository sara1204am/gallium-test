import { NextResponse } from 'next/server';
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { resolveSystemViewService } from '@/server/services/system-browser-view.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// GET /api/system-browser-views?moduleId=&role=
// Resolves the highest-priority system view for (moduleId, role). `role` is
// optional; a null role matches views defined for all roles. Returns the view
// or null (Spec B SV3).
export const GET = withAuth(async ({ req, ctx }) => {
  const moduleId = req.nextUrl.searchParams.get('moduleId') ?? '';
  if (!moduleId) return NextResponse.json({ error: { code: 'module_id_required' } }, { status: 400 });
  const role = req.nextUrl.searchParams.get('role');
  const view = await resolveSystemViewService(ctx, moduleId, role?.length ? role : null);
  return json(view);
});
