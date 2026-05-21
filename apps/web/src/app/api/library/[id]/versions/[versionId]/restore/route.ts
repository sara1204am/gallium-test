import { NextResponse } from 'next/server';
import { json, fromHttpError } from '@/server/http/response';
import { HttpError } from '@/server/http/errors';
import { withAuth } from '@/server/http/with-auth';
import { restoreVersion } from '@/server/services/library.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth<{ id: string; versionId: string }>(async ({ ctx, claims, params }) => {
  try {
    const item = await restoreVersion(ctx, claims.roles, claims.sub, params.id, params.versionId);
    return json({ item });
  } catch (e) {
    if (e instanceof HttpError) return fromHttpError(e);
    ctx.logger.error({ err: e }, 'POST /api/library/[id]/versions/[versionId]/restore');
    return NextResponse.json({ error: { code: 'internal' } }, { status: 500 });
  }
});
