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

// CRIT-4 — per-request CSP nonce. A 128-bit random value (UUIDv4) is
// base64-encoded and stamped on every response. The same nonce is injected
// into the request headers as `x-nonce` so server components (root layout,
// Next.js <Script>) can read it via `headers().get('x-nonce')` and stamp
// it on inline <script> elements. `script-src` uses `'strict-dynamic'` so
// the nonce is the trust anchor — nonced scripts may load any further
// script regardless of origin, and the `'self'`/https fallbacks in
// `script-src` are ignored when `'strict-dynamic'` is present (per CSP3).
//
// `style-src` uses `'unsafe-inline'` with NO nonce (the spec mechanics are
// documented at the directive itself in buildCsp below). PrimeReact and
// Tailwind v4 both inject <style> elements and inline style attributes at
// runtime, so locking styles down with nonces/hashes would require rewriting
// every emitting site. XSS-via-CSS is a limited attack surface (no script
// execution, and CSS cannot exfiltrate cookies); the planned Tier-2
// mitigation is Trusted Types + per-component style hashes.
// Development relaxes script-src and a few transport directives. Under Next 16
// the dev server runs on Turbopack, whose HMR + React dev tooling use eval()
// and inject NON-nonced inline bootstrap scripts, and it serves plain HTTP on
// localhost over a ws:// HMR socket. The production CSP (nonce + 'strict-dynamic'
// + upgrade-insecure-requests) blocks all of that. So in development we use
// 'unsafe-inline'/'unsafe-eval' (which makes the nonce/'strict-dynamic' moot, so
// they are dropped), allow ws:, and omit upgrade-insecure-requests. Only the
// literal 'development' value relaxes — NODE_ENV='test' (vitest) and
// 'production' both keep the strict policy the csp.test contract pins.
const IS_DEV = process.env.NODE_ENV === 'development';

function buildCsp(nonce: string): string {
  return [
    `default-src 'self'`,
    IS_DEV
      ? `script-src 'self' 'unsafe-inline' 'unsafe-eval'`
      : `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'`,
    // style-src deliberately carries NO nonce. Per the CSP spec, a nonce in a
    // source list makes the browser IGNORE 'unsafe-inline' — and React inline
    // `style={…}` attributes (used across the app + PrimeReact + Tailwind v4
    // runtime injection) CANNOT carry a nonce, so a nonce here blocks them
    // outright. The nonce added zero protection (it can't cover style attributes)
    // and only broke inline styling; 'unsafe-inline' is the intended and only
    // workable posture for styles. This was masked before Next 16 because the
    // middleware did not run under `next dev`; once it does, the nonce'd policy
    // strips every inline style. script-src keeps its nonce + strict-dynamic —
    // that is the XSS-critical directive and is unaffected.
    `style-src 'self' 'unsafe-inline'`,
    // img-src: presigned MinIO GET URLs (avatars, DMS/image previews) are loaded
    // as <img>. In prod MINIO_PUBLIC_ENDPOINT is https (covered by `https:`); in
    // local dev MinIO is http://localhost:9200 — a DISTINCT origin from the app at
    // :3650 — so dev must allow the localhost http origin or every MinIO-backed
    // <img> is blocked. Targeted localhost (not blanket `http:`) and port-wildcard
    // so it survives the host MinIO port changing (9100→9200, …).
    IS_DEV
      ? `img-src 'self' data: blob: https: http://localhost:* http://127.0.0.1:*`
      : `img-src 'self' data: blob: https:`,
    `font-src 'self' data:`,
    // connect-src: the DMS upload PUTs the file directly to a presigned MinIO URL
    // via XHR (and other fetches hit `/api` = 'self' + the ws:// sync socket). In
    // prod the MinIO public endpoint is https (covered by `https:`); in local dev
    // it is http://localhost:9200, a distinct origin from the app — without the
    // explicit localhost http allowance the browser BLOCKS the upload PUT and it
    // fails at the network layer ("Upload failed during transfer. Try again.").
    // This regressed when Next 16 began running middleware (and thus the CSP)
    // under `next dev`; pre-16 the policy was never enforced in dev. Same class of
    // dev-only regression as the style-src note above.
    IS_DEV
      ? `connect-src 'self' ws: wss: https: http://localhost:* http://127.0.0.1:*`
      : `connect-src 'self' wss: https:`,
    `object-src 'none'`,
    `base-uri 'self'`,
    `form-action 'self'`,
    `frame-ancestors 'self'`,
    ...(IS_DEV ? [] : [`upgrade-insecure-requests`]),
  ].join('; ');
}

function applySecurityHeaders(response: NextResponse, nonce: string): NextResponse {
  response.headers.set('Content-Security-Policy', buildCsp(nonce));
  // Echo the nonce in a response header too — this lets the browser (and
  // test harnesses) verify what nonce the request was issued, and gives
  // client-side code a single source of truth if it ever needs to mint a
  // matching inline <style>/<script> tag.
  response.headers.set('x-nonce', nonce);
  return response;
}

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
  // Version probe — public/unauthenticated like /api/health. Lets public/login
  // pages detect a new deploy (→ prompt reload) and external uptime checks read
  // the version without a staff token. See .claude/rules/versioning.md.
  '/api/version',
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
  // Report-as-API (rpt-4-data): cookieless external clients authenticate with an
  // x-api-key header, so the edge gate must let them through — the route handler
  // runs the real per-key auth/scope check (missing/invalid/slug-not-allowed).
  '/api/reports/v1',
  // Public hash verification + CRL — documented public surfaces. /verify/[hash]
  // reads a report by its capability hash (rate-limited); /pki/crl serves the
  // certificate revocation list. Both are anonymous by design.
  '/api/reports/verify',
  '/api/reports/pki/crl',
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

// IMP-3 — verify each audience with its OWN secret, mirroring the signers:
// staff tokens are signed with JWT_SECRET_STAFF (jwt.ts) and portal tokens
// with JWT_SECRET_PORTAL (portal-jwt.ts), each falling back to the legacy
// shared JWT_SECRET. We replicate that fallback precedence here so the edge
// gate verifies with the same secret the Node runtime used to sign — and so
// secret rotation works (a token minted under either the new or the legacy
// secret still verifies). Both bindings are read from process.env at module
// init; the values are resolved at runtime under Next 16.
const staffSecret = new TextEncoder().encode(
  process.env.JWT_SECRET_STAFF ?? process.env.JWT_SECRET ?? '',
);
const portalSecret = new TextEncoder().encode(
  process.env.JWT_SECRET_PORTAL ?? process.env.JWT_SECRET ?? '',
);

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
  const secret = audience === 'portal' ? portalSecret : staffSecret;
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

  // CRIT-4 — generate the per-request CSP nonce first thing, then derive
  // the request-header bag we'll forward to downstream handlers. Every
  // NextResponse.next() in this function uses the same `reqHeaders` so
  // server components and Next.js internals can read the nonce via
  // `headers().get('x-nonce')` and stamp it on inline <script>/<style>.
  const nonce = Buffer.from(crypto.randomUUID()).toString('base64');
  const reqHeaders = new Headers(req.headers);
  reqHeaders.set('x-nonce', nonce);

  // Portal surface — distinct token, distinct login redirect, distinct
  // cross-token guard. Public portal paths fall through.
  if (isPortalRoute(pathname)) {
    if (isPortalPublic(pathname)) {
      // Mark public portal routes so the portal app layout skips its auth
      // check. Must inject via request headers (not response headers) —
      // NextResponse response headers go to the browser, while
      // NextResponse.next({ request: { headers } }) injects into the server
      // component request context readable by headers().
      reqHeaders.set('x-portal-public', '1');
      return applySecurityHeaders(
        NextResponse.next({ request: { headers: reqHeaders } }),
        nonce,
      );
    }
    const portalToken = req.cookies.get(PORTAL_COOKIE)?.value;
    const ok = portalToken ? await verifyToken(portalToken, 'portal') : false;
    if (ok) {
      // Inject pathname into the request so server component layouts can
      // detect the active segment without a client-side router read.
      reqHeaders.set('x-pathname', pathname);
      return applySecurityHeaders(
        NextResponse.next({ request: { headers: reqHeaders } }),
        nonce,
      );
    }
    if (pathname.startsWith('/api/')) {
      return applySecurityHeaders(apiUnauthorized(), nonce);
    }
    return applySecurityHeaders(loginRedirect(req, '/portal/login'), nonce);
  }

  // Staff surface. Public paths pass; everything else requires a staff
  // token (aud=staff). A portal cookie alone does NOT pass here — it would
  // verify as portal audience and so we explicitly never check it.
  if (isPublic(pathname)) {
    return applySecurityHeaders(
      NextResponse.next({ request: { headers: reqHeaders } }),
      nonce,
    );
  }

  const staffToken = req.cookies.get(STAFF_COOKIE)?.value;
  const ok = staffToken ? await verifyToken(staffToken, 'staff') : false;
  if (ok) {
    return applySecurityHeaders(
      NextResponse.next({ request: { headers: reqHeaders } }),
      nonce,
    );
  }
  if (pathname.startsWith('/api/')) {
    return applySecurityHeaders(apiUnauthorized(), nonce);
  }
  return applySecurityHeaders(loginRedirect(req, '/login'), nonce);
}

// Skip Next.js internals + static assets. Public PWA assets (web app manifest,
// the offline fallback) must bypass the auth gate so the browser/service worker
// can fetch them without a session — otherwise they 307 to /login and the PWA
// manifest/offline page fail to load. The service worker itself is at
// /serwist/sw.js and is already covered by the `.js$` exclusion.
export const config = {
  matcher: [
    '/((?!_next/|favicon.ico|manifest.json|manifest.webmanifest|offline.html|.*\\.(?:png|jpg|svg|ico|woff|woff2|css|js)$).*)',
  ],
};
