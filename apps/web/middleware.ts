// Edge middleware. Verifies the JWT signature on every protected route so a
// forged or tampered cookie can't pass the edge gate. The full claims
// inspection (role checks, password-change watermark, CSRF) still happens
// inside the Node.js runtime via `withAuth` / `withPortalAuth`, but the
// signature gate at the edge closes the defence-in-depth gap.
//
// Cross-token guard: staff tokens (aud=staff) and portal tokens
// (aud=portal) live in different cookies and are rejected by the wrong
// namespace at this layer — a portal cookie cannot reach `/api/*` (staff)
// and a staff cookie cannot reach `/api/portal/*` or any `/portal/*` page.
//
// `jose` runs on the Edge runtime via WebCrypto.
import { type NextRequest, NextResponse } from 'next/server';
import { jwtVerify } from 'jose';

const PUBLIC_PATHS = [
  '/login',
  '/signup',
  '/forgot-password',
  '/reset-password',
  '/invitation',
  '/auth/recover',
  '/api/auth/login',
  '/api/auth/logout',
  '/api/auth/refresh',
  // Passkey: authentication is anonymous (you're logging in); recovery is
  // anonymous (you've lost everything). register + recovery-codes/generate
  // require auth — caught by the cookie-presence check below.
  '/api/auth/passkey/authenticate',
  '/api/auth/passkey/recovery',
  '/api/auth/accept-invite',
  '/api/health',
  // QuickLink public surface — published library items shareable without login.
  // The page (/library/ql/[slug]) and the file-download endpoint
  // (/api/library/ql/[slug]/download) must be reachable by unauthenticated
  // external users. The service layer enforces status=published + scan check.
  '/library/ql',
  '/api/library/ql',
  // Document hash verification — public, rate-limited by IP in the page.
  '/verify',
  // Public reports — published templates shareable without login. The page
  // (/public-reports/[slug]) and the generate/download endpoints must be
  // reachable by unauthenticated external users. The route handlers enforce
  // isPublished + publicConfig.isPublic, rate limiting, captcha and watermark.
  '/public-reports',
  '/api/reports/generate/public',
  '/api/reports/download/public',
  // Trusted worker→web server-to-server endpoints (sign, resolve). These are
  // called by the worker with only an x-internal-secret header (no staff
  // cookie), so the edge gate must let them through; each route handler runs
  // its own timing-safe x-internal-secret check as the real auth boundary and
  // rejects with 401 when the secret is missing or wrong.
  '/api/reports/internal',
];

// Portal-public surface — all routes reachable without a portal token.
// Auth pages (login, signup, forgot, reset, verify), their API handlers,
// and the legacy magic-link paths are all pre-authentication.
const PORTAL_PUBLIC_PATHS = [
  // Pages
  '/portal/login',
  '/portal/signup',
  '/portal/forgot-password',
  '/portal/reset-password',
  '/portal/verify-email',
  '/portal/verify',           // legacy magic-link verify page
  '/portal/signup-invited',
  // API — unauthenticated auth handlers (v2)
  '/api/portal/login',
  '/api/portal/logout',
  '/api/portal/signup',
  '/api/portal/signup-with-invitation',
  '/api/portal/verify-email',
  '/api/portal/resend-verification',
  '/api/portal/forgot-password',
  '/api/portal/reset-password',
  // Legacy magic-link API (kept until v1 routes are fully retired)
  '/api/auth/portal/magic-link',
  '/api/auth/portal/verify',
  '/api/auth/portal/logout',
];

const STAFF_COOKIE = 'ga10_token';
const PORTAL_COOKIE = 'ga10_portal_token';

// JWT_SECRET is statically inlined at build time by Next.js, so this binding
// is captured at module init and the edge worker doesn't need to re-read
// process.env on every request.
const secret = new TextEncoder().encode(process.env.JWT_SECRET ?? '');

function isPublic(pathname: string): boolean {
  if (pathname === '/' || pathname === '/favicon.ico') return true;
  for (const p of PUBLIC_PATHS) {
    if (pathname === p || pathname.startsWith(`${p}/`)) return true;
  }
  return false;
}

function isPortalPublic(pathname: string): boolean {
  for (const p of PORTAL_PUBLIC_PATHS) {
    if (pathname === p || pathname.startsWith(`${p}/`)) return true;
  }
  return false;
}

function isPortalRoute(pathname: string): boolean {
  return pathname === '/portal' ||
    pathname.startsWith('/portal/') ||
    pathname.startsWith('/api/portal/') ||
    pathname.startsWith('/api/auth/portal/');
}

async function verifyToken(token: string, audience: 'staff' | 'portal'): Promise<boolean> {
  if (secret.length === 0) return false;
  try {
    await jwtVerify(token, secret, { algorithms: ['HS256'], audience });
    return true;
  } catch {
    return false;
  }
}

function apiUnauthorized(): NextResponse {
  return NextResponse.json({ error: { code: 'unauthorized' } }, { status: 401 });
}

function loginRedirect(req: NextRequest, target: '/login' | '/portal/login'): NextResponse {
  const url = req.nextUrl.clone();
  url.pathname = target;
  url.search = '';
  url.searchParams.set('next', `${req.nextUrl.pathname}${req.nextUrl.search}`);
  return NextResponse.redirect(url);
}

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  // Portal surface — distinct token, distinct login redirect, distinct
  // cross-token guard. Public portal paths fall through.
  if (isPortalRoute(pathname)) {
    if (isPortalPublic(pathname)) {
      // Mark public portal routes so the portal app layout skips its auth
      // check. Must inject via request headers (not response headers) —
      // NextResponse response headers go to the browser, while
      // NextResponse.next({ request: { headers } }) injects into the server
      // component request context readable by headers().
      const reqHeaders = new Headers(req.headers);
      reqHeaders.set('x-portal-public', '1');
      return NextResponse.next({ request: { headers: reqHeaders } });
    }
    const portalToken = req.cookies.get(PORTAL_COOKIE)?.value;
    const ok = portalToken ? await verifyToken(portalToken, 'portal') : false;
    if (ok) {
      // Inject pathname into the request so server component layouts can
      // detect the active segment without a client-side router read.
      const reqHeaders = new Headers(req.headers);
      reqHeaders.set('x-pathname', pathname);
      return NextResponse.next({ request: { headers: reqHeaders } });
    }
    if (pathname.startsWith('/api/')) return apiUnauthorized();
    return loginRedirect(req, '/portal/login');
  }

  // Staff surface. Public paths pass; everything else requires a staff
  // token (aud=staff). A portal cookie alone does NOT pass here — it would
  // verify as portal audience and so we explicitly never check it.
  if (isPublic(pathname)) return NextResponse.next();

  const staffToken = req.cookies.get(STAFF_COOKIE)?.value;
  const ok = staffToken ? await verifyToken(staffToken, 'staff') : false;
  if (ok) return NextResponse.next();
  if (pathname.startsWith('/api/')) return apiUnauthorized();
  return loginRedirect(req, '/login');
}

// Skip Next.js internals + static assets.
export const config = {
  matcher: ['/((?!_next/|favicon.ico|.*\\.(?:png|jpg|svg|ico|woff|woff2|css|js)$).*)'],
};
