/**
 * Form Engine authoring — shared auth / Casbin helper.
 *
 * Every FE-2 route handler calls `requireFeAuth(req, action)` to:
 *  1. Verify the JWT (via requireAuth)
 *  2. Enforce Casbin `form-engine` resource with the split action (SD-1)
 *     - reads  → action = 'read'
 *     - mutations → action = 'author'
 *     - publish  → action = 'publish'
 *  3. Return the request context + claims so the handler can proceed.
 *
 * CSRF is handled automatically by the caller — GET/HEAD skip it; POST/PUT/
 * PATCH/DELETE include `verifyCsrf(req)` before the call.
 *
 * Permission mapping per PERMISSIONS_MATRIX.md + FE-2 scope (SD-1):
 *   resource:  form-engine
 *   actions:   read | author | publish
 *   granted to: admin (all three), superadmin (wildcard)
 *   (form-author capability — SD-2 default: admin-only for now)
 */

import { NextResponse, type NextRequest } from 'next/server';
import { ZodError } from 'zod';
import { buildContext, extractIp, type RequestContext } from '@/server/http/context';
import { fromHttpError } from '@/server/http/response';
import { requireAuth } from '@/server/http/with-auth';
import { enforce } from '@/server/auth/acl';
import { verifyCsrf } from '@/server/auth/csrf';
import { ForbiddenError, HttpError, ValidationError } from '@/server/http/errors';
import type { AccessClaims } from '@/server/auth/jwt';

export type FeAction = 'read' | 'author' | 'publish';

export const FE_RESOURCE = 'form-engine';

export interface FeAuthResult {
  ctx: RequestContext;
  claims: AccessClaims;
}

/**
 * Run auth + Casbin enforcement for a form-engine route.
 * Callers that need CSRF should call `verifyCsrf(req)` BEFORE this helper.
 */
export async function requireFeAuth(
  req: NextRequest,
  action: FeAction,
): Promise<FeAuthResult | NextResponse> {
  const ctx = buildContext({ ip: extractIp(req) });
  try {
    const claims = await requireAuth(req);
    ctx.user = {
      id: claims.sub,
      email: claims.email,
      roles: claims.roles,
      officeIds: claims.officeIds,
    };

    const allowed = await enforce(claims.roles, FE_RESOURCE, action);
    if (!allowed) {
      return fromHttpError(new ForbiddenError('form_engine_forbidden'));
    }

    return { ctx, claims };
  } catch (e) {
    if (e instanceof ZodError) return fromHttpError(new ValidationError(e.flatten()));
    if (e instanceof HttpError) return fromHttpError(e);
    ctx.logger.error({ err: e, path: req.nextUrl.pathname }, 'fe-auth: unexpected error');
    return NextResponse.json({ error: { code: 'internal' } }, { status: 500 });
  }
}

/** True if requireFeAuth returned a NextResponse (i.e. auth failed). */
export function isAuthError(v: FeAuthResult | NextResponse): v is NextResponse {
  return v instanceof NextResponse;
}
