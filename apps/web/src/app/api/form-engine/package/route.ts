/**
 * GET /api/form-engine/package
 *
 * P1 — Build the full v0.4.x package for the singleton project's active
 * component. Calls the package-builder service and returns the JSON artifact
 * plus any advisory expression issues.
 * Casbin: form-engine / read (building is a read; publishing is separate POST).
 *
 * Ported from casper-zn45 /package route (the HTTP /version + If-Modified-Since
 * pull-sync is dropped — apply is in-process, PLAN §5).
 */

import { NextResponse, type NextRequest } from 'next/server';
import { fromHttpError, json } from '@/server/http/response';
import { HttpError, NotFoundError } from '@/server/http/errors';
import { resolveSingletonProjectId } from '@/server/services/form-engine/authoring.service';
import { buildPackage } from '@/server/services/form-engine/publish.service';
import { requireFeAuth, isAuthError } from '../_helpers/fe-auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = await requireFeAuth(req, 'read');
  if (isAuthError(auth)) return auth;
  const { ctx } = auth;

  try {
    const projectId = await resolveSingletonProjectId(ctx.prisma);
    if (!projectId) {
      return fromHttpError(new NotFoundError('no_form_engine_project'));
    }

    const { pkg, expressionIssues } = await buildPackage(ctx, projectId);
    return json({ package: pkg, expressionIssues });
  } catch (e) {
    if (e instanceof HttpError) return fromHttpError(e);
    ctx.logger.error({ err: e }, 'GET /api/form-engine/package: unexpected error');
    return NextResponse.json({ error: { code: 'internal' } }, { status: 500 });
  }
}
