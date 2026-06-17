// Auth wrapper for App Router route handlers.
//
// Replaces the legacy `requireAuth(req)` standalone call. The wrapper composes
// (in order): IP extraction, JWT verification, CSRF double-submit verification
// for mutations, role check (optional), and uniform error→response mapping.
//
// CSRF defaults to true; pass `{ csrf: false }` only when the route is
// genuinely callable without a session cookie (the wrapper still verifies
// auth — there is no `auth: false` option, see the route-handler docs for
// the small set of pre-auth endpoints that must remain unwrapped).
//
// The original `requireAuth` is kept for backward compatibility with handlers
// that haven't been migrated yet, but new code should use `withAuth`.
import { NextResponse, type NextRequest } from 'next/server';
import { ZodError } from 'zod';
import { COOKIE_NAMES } from '../auth/cookies';
import { verifyAccessToken, type AccessClaims } from '../auth/jwt';
import { verifyCsrf } from '../auth/csrf';
import {
  ForbiddenError,
  HttpError,
  UnauthorizedError,
  ValidationError,
} from './errors';
import { buildContext, extractIp, type RequestContext } from './context';
import { fromHttpError } from './response';
import { logger } from '../logger';
import { prisma } from '../prisma';
import { auditContext } from '../prisma-audit';
import { redis } from '../redis';
import { isJtiRevoked } from '../auth/revocation';

// Session-invalidation gate. If the user's `passwordChangedAt` watermark is
// newer than the JWT's `iat`, the token was issued before a password rotation
// and must be rejected. Done as a separate query so verifyAccessToken stays
// pure (signature only); the cost is one indexed PK lookup per request.
async function assertTokenStillFresh(claims: AccessClaims): Promise<void> {
  const row = await prisma.user.findUnique({
    where: { id: claims.sub },
    select: { passwordChangedAt: true },
  });
  if (!row) throw new UnauthorizedError('user_not_found');
  if (row.passwordChangedAt) {
    // claims.iat is seconds since epoch; passwordChangedAt is a Date in ms.
    const tokenIssuedMs = claims.iat * 1000;
    if (tokenIssuedMs > 0 && tokenIssuedMs < row.passwordChangedAt.getTime()) {
      throw new UnauthorizedError('token_invalidated');
    }
  }
}

// ─── Sync v2 rollout gate (F9 ROLLOUT-001 / ROLLOUT-004) ─────────────────────
// `assertSyncV2` lives in `./sync-version` (a tiny module that imports only
// `env`, so it is unit-testable without the auth/logger/prisma chain). It is
// re-exported here so route handlers can import the rollout gate alongside
// `withAuth` from a single module.
export { assertSyncV2, resolveSyncCutoffMs } from './sync-version';

export async function requireAuth(req: NextRequest): Promise<AccessClaims> {
  const token = req.cookies.get(COOKIE_NAMES.access)?.value;
  if (!token) throw new UnauthorizedError('token_missing');
  const claims = await verifyAccessToken(token);
  // Revocation gate — a token whose `jti` was revoked (logout / kill-switch)
  // is rejected even though its signature still verifies. Without this, logout
  // only clears cookies and an exfiltrated token stays valid until `exp`.
  if (await isJtiRevoked(redis, claims.jti)) {
    throw new UnauthorizedError('token_revoked');
  }
  await assertTokenStillFresh(claims);
  return claims;
}

export interface WithAuthOptions {
  /** Verify CSRF double-submit header. Default: true. Set false only for routes that read state. */
  csrf?: boolean;
  /** Required roles (any-of). Empty/undefined = no role check. */
  roles?: string[];
}

export interface AuthedHandlerContext<Params = unknown> {
  req: NextRequest;
  ctx: RequestContext;
  claims: AccessClaims;
  params: Params;
}

export type AuthedHandler<Params = unknown> = (
  c: AuthedHandlerContext<Params>,
) => Promise<NextResponse> | NextResponse;

const isMutation = (method: string): boolean =>
  method === 'POST' || method === 'PUT' || method === 'PATCH' || method === 'DELETE';

export function withAuth<Params = unknown>(
  handler: AuthedHandler<Params>,
  options: WithAuthOptions = {},
): (req: NextRequest, routeCtx: { params: Promise<Params> }) => Promise<NextResponse> {
  const csrfRequired = options.csrf !== false;
  const requiredRoles = options.roles ?? [];

  return async (req, routeCtx) => {
    const ctx = buildContext({ ip: extractIp(req) });
    try {
      const claims = await requireAuth(req);
      ctx.user = {
        id: claims.sub,
        email: claims.email,
        roles: claims.roles,
        officeIds: claims.officeIds,
      };
      // `buildContext` seeded the audit context with userId=null (the user was
      // unknown pre-auth); now that the JWT is verified, attribute audit writes
      // to the real actor so the History timeline shows their name, not "System".
      auditContext.enterWith({ userId: claims.sub });

      if (csrfRequired && isMutation(req.method)) {
        verifyCsrf(req);
      }

      if (requiredRoles.length > 0) {
        const has = claims.roles.some((r) => requiredRoles.includes(r) || r === 'super_admin');
        if (!has) throw new ForbiddenError('insufficient_role');
      }

      const params = (await routeCtx.params) as Params;
      return await handler({ req, ctx, claims, params });
    } catch (e) {
      if (e instanceof ZodError) return fromHttpError(new ValidationError(e.flatten()));
      if (e instanceof HttpError) {
        logger.warn(
          { code: e.code, status: e.status, requestId: ctx.requestId, path: req.nextUrl.pathname },
          'withAuth: rejected',
        );
        return fromHttpError(e);
      }
      logger.error({ err: e, requestId: ctx.requestId, path: req.nextUrl.pathname }, 'withAuth: unexpected error');
      return NextResponse.json({ error: { code: 'internal' } }, { status: 500 });
    }
  };
}
