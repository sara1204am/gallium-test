/**
 * GET /api/form-engine/project
 *
 * Returns the singleton Form Engine project together with its components
 * (count-decorated). This is the dashboard's bootstrap endpoint and the
 * canonical source for the project language list — UI surfaces that need
 * `languages` (services / catalogs / reviewer) read it from here rather than
 * hardcoding `['en','fr','es','ar']`.
 *
 * Casbin: form-engine / read.
 */

import { NextResponse, type NextRequest } from 'next/server';
import { fromHttpError, json } from '@/server/http/response';
import { HttpError } from '@/server/http/errors';
import { getProject } from '@/server/services/form-engine/authoring.service';
import { requireFeAuth, isAuthError } from '../_helpers/fe-auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = await requireFeAuth(req, 'read');
  if (isAuthError(auth)) return auth;
  const { ctx } = auth;

  try {
    const { project, components } = await getProject(ctx);
    return json({ project, components });
  } catch (e) {
    if (e instanceof HttpError) return fromHttpError(e);
    ctx.logger.error({ err: e }, 'GET /api/form-engine/project');
    return NextResponse.json({ error: { code: 'internal' } }, { status: 500 });
  }
}
