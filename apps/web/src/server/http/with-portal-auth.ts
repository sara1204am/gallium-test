// Portal counterpart to `withAuth`. Verifies the portal JWT (audience =
// "portal"), checks the password-changed-at watermark on `person_account`,
// enforces double-submit CSRF against the portal cookie, and optionally
// requires the OTP-verified flag.
//
// Staff tokens cannot pass here (audience mismatch on jwtVerify). Portal
// tokens cannot pass `withAuth` for the same reason — the cross-token guard
// is enforced symmetrically at the JWT layer.
import { NextResponse, type NextRequest } from 'next/server';
import { ZodError } from 'zod';
import { timingSafeEqual } from 'node:crypto';
import {
  PORTAL_COOKIE_NAMES,
} from '../auth/portal-cookies';
import {
  verifyPortalAccessToken,
  type PortalAccessClaims,
} from '../auth/portal-jwt';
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

// v2 portal tokens are minted against the `beneficiary` row itself, so the
// subject equals the beneficiaryId. Legacy v1 magic-link tokens use a separate
// `person_account.id` as the subject — we branch on that to keep both flows
// alive during the big-bang cut-over.
function isV2Token(claims: PortalAccessClaims): boolean {
  return claims.sub === claims.beneficiaryId;
}

// v2: the beneficiary IS the auth subject. Validate status / lockout / the
// session watermark (bumped on password change/reset/revoke) + the legacy
// passwordChangedAt watermark for tokens minted before sessionVersion existed.
async function assertBeneficiaryActive(claims: PortalAccessClaims): Promise<void> {
  const row = await prisma.beneficiary.findUnique({
    where: { id: claims.beneficiaryId },
    select: {
      status: true,
      softDelete: true,
      sessionVersion: true,
      passwordChangedAt: true,
      lockedUntil: true,
    },
  });
  if (!row || row.softDelete) throw new UnauthorizedError('portal_account_missing');
  if (row.status !== 'active') throw new ForbiddenError('portal_account_suspended');
  // Auto-unlock is implicit: we only reject while the window is still open.
  if (row.lockedUntil && row.lockedUntil.getTime() > Date.now()) {
    throw new ForbiddenError('portal_account_locked');
  }
  if (claims.sessionVersion < row.sessionVersion) {
    throw new UnauthorizedError('portal_token_invalidated');
  }
  if (row.passwordChangedAt) {
    const tokenIssuedMs = claims.iat * 1000;
    if (tokenIssuedMs > 0 && tokenIssuedMs < row.passwordChangedAt.getTime()) {
      throw new UnauthorizedError('portal_token_invalidated');
    }
  }
}

// Legacy v1: subject is a person_account.id.
async function assertAccountActive(claims: PortalAccessClaims): Promise<void> {
  const row = await prisma.person_account.findUnique({
    where: { id: claims.sub },
    select: { status: true, softDelete: true, passwordChangedAt: true },
  });
  if (!row || row.softDelete) throw new UnauthorizedError('portal_account_missing');
  if (row.status !== 'active') throw new ForbiddenError('portal_account_suspended');
  if (row.passwordChangedAt) {
    const tokenIssuedMs = claims.iat * 1000;
    if (tokenIssuedMs > 0 && tokenIssuedMs < row.passwordChangedAt.getTime()) {
      throw new UnauthorizedError('portal_token_invalidated');
    }
  }
}

function verifyPortalCsrf(req: Request): void {
  const cookieHeader = req.headers.get('cookie') ?? '';
  const cookieValue = readCookie(cookieHeader, PORTAL_COOKIE_NAMES.csrf);
  const headerValue = req.headers.get('x-csrf-token');
  if (!cookieValue || !headerValue) throw new ForbiddenError('csrf_missing');
  const a = Buffer.from(cookieValue);
  const b = Buffer.from(headerValue);
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    throw new ForbiddenError('csrf_mismatch');
  }
}

function readCookie(header: string, name: string): string | null {
  for (const part of header.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === name) return decodeURIComponent(rest.join('='));
  }
  return null;
}

export interface WithPortalAuthOptions {
  csrf?: boolean;
  /** Require OTP-verified session (e.g. for sensitive DMS reads). Default: false. */
  otpRequired?: boolean;
}

export interface PortalHandlerContext<Params = unknown> {
  req: NextRequest;
  ctx: RequestContext;
  claims: PortalAccessClaims;
  params: Params;
}

export type PortalHandler<Params = unknown> = (
  c: PortalHandlerContext<Params>,
) => Promise<NextResponse> | NextResponse;

const isMutation = (method: string): boolean =>
  method === 'POST' || method === 'PUT' || method === 'PATCH' || method === 'DELETE';

export async function requirePortalAuth(req: NextRequest): Promise<PortalAccessClaims> {
  const token = req.cookies.get(PORTAL_COOKIE_NAMES.access)?.value;
  if (!token) throw new UnauthorizedError('portal_token_missing');
  const claims = await verifyPortalAccessToken(token);
  if (isV2Token(claims)) {
    await assertBeneficiaryActive(claims);
  } else {
    await assertAccountActive(claims);
  }
  return claims;
}

export function withPortalAuth<Params = unknown>(
  handler: PortalHandler<Params>,
  options: WithPortalAuthOptions = {},
): (req: NextRequest, routeCtx: { params: Promise<Params> }) => Promise<NextResponse> {
  const csrfRequired = options.csrf !== false;
  const otpRequired = options.otpRequired === true;

  return async (req, routeCtx) => {
    const ctx = buildContext({ ip: extractIp(req) });
    try {
      const claims = await requirePortalAuth(req);
      // Portal users have no staff officeIds; pin the context to the
      // beneficiary so downstream services can scope by that id.
      ctx.user = {
        id: claims.sub,
        email: claims.email,
        roles: ['portal'],
        officeIds: [],
      };

      if (csrfRequired && isMutation(req.method)) verifyPortalCsrf(req);
      // OTP gating is a v1-only concept (magic-link → OTP step-up). v2 tokens
      // never carry an OTP requirement; the option is ignored for them.
      if (otpRequired && !isV2Token(claims) && !(claims.otpVerifiedAt > 0)) {
        throw new ForbiddenError('otp_required');
      }

      const params = (await routeCtx.params) as Params;
      return await handler({ req, ctx, claims, params });
    } catch (e) {
      if (e instanceof ZodError) return fromHttpError(new ValidationError(e.flatten()));
      if (e instanceof HttpError) return fromHttpError(e);
      logger.error({ err: e, requestId: ctx.requestId, path: req.nextUrl.pathname }, 'withPortalAuth: unexpected error');
      return NextResponse.json({ error: { code: 'internal' } }, { status: 500 });
    }
  };
}
