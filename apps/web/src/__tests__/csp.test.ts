// CRIT-4 — per-request Content-Security-Policy nonce.
//
// The middleware (`apps/web/src/middleware.ts`) generates a fresh nonce on
// every request and stamps it on the response as both `Content-Security-
// Policy` and `x-nonce`. These tests pin the contract the rest of the
// platform depends on: any inline <script>/<style> we want to allow must
// be readable from `headers().get('x-nonce')` inside a server component,
// and every response (page, 401, redirect) must carry a CSP.
//
// We exercise the middleware via `new NextRequest(...)` against a few
// representative paths so we cover both the public-route branch and the
// staff-protected branch.
import { describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { middleware } from '../middleware';

function makeReq(pathname: string, search = ''): NextRequest {
  return new NextRequest(new URL(`http://localhost:3000${pathname}${search}`));
}

function getCsp(res: Response): string {
  const csp = res.headers.get('Content-Security-Policy');
  expect(csp, 'CSP header must be present on every response').toBeTruthy();
  return csp ?? '';
}

describe('CRIT-4 — middleware CSP nonce', () => {
  it('emits a Content-Security-Policy on a public route', async () => {
    const res = await middleware(makeReq('/login'));
    const csp = getCsp(res);
    expect(csp).toMatch(/^default-src 'self'/);
  });

  it('stamps a nonce on script-src with strict-dynamic as the trust anchor', async () => {
    const res = await middleware(makeReq('/login'));
    const csp = getCsp(res);
    // script-src carries a `nonce-...` value and the `strict-dynamic`
    // keyword — together they make the nonce the only thing that matters
    // for script execution (the `'self'`/https fallbacks are ignored when
    // `strict-dynamic` is present, per CSP3).
    expect(csp).toMatch(/script-src [^;]*'nonce-[^']+'/);
    expect(csp).toMatch(/script-src [^;]*'strict-dynamic'/);
  });

  it('keeps style-src on unsafe-inline WITHOUT a nonce (inline style attrs must work)', async () => {
    const res = await middleware(makeReq('/login'));
    const csp = getCsp(res);
    // style-src MUST rely on 'unsafe-inline' and MUST NOT carry a nonce: per the
    // CSP spec a nonce makes the browser ignore 'unsafe-inline', and React inline
    // `style={…}` attributes (app-wide + PrimeReact + Tailwind v4 runtime
    // injection) cannot carry a nonce — a nonce here would block every inline
    // style. See the buildCsp comment in middleware.ts.
    expect(csp).toMatch(/style-src [^;]*'unsafe-inline'/);
    expect(csp).not.toMatch(/style-src [^;]*'nonce-/);
  });

  it('locks down object-src, base-uri, form-action, frame-ancestors', async () => {
    const res = await middleware(makeReq('/login'));
    const csp = getCsp(res);
    expect(csp).toMatch(/object-src 'none'/);
    expect(csp).toMatch(/base-uri 'self'/);
    expect(csp).toMatch(/form-action 'self'/);
    expect(csp).toMatch(/frame-ancestors 'self'/);
  });

  it('allows the MinIO storage origin on connect-src/img-src/frame-src (presigned upload + preview)', async () => {
    // vitest.setup.ts pins MINIO_ENDPOINT=http://localhost:9000. The presigned
    // upload PUT (connect-src), image preview (img-src) and PDF preview iframe
    // (frame-src) all load from this cross-origin host — the dev http:// origin
    // is not covered by the blanket `https:` source, so it must be listed.
    const res = await middleware(makeReq('/login'));
    const csp = getCsp(res);
    expect(csp).toMatch(/connect-src [^;]*http:\/\/localhost:9000/);
    expect(csp).toMatch(/img-src [^;]*http:\/\/localhost:9000/);
    expect(csp).toMatch(/frame-src [^;]*http:\/\/localhost:9000/);
  });

  it('enables upgrade-insecure-requests so http:// subresources upgrade automatically', async () => {
    const res = await middleware(makeReq('/login'));
    const csp = getCsp(res);
    expect(csp).toMatch(/upgrade-insecure-requests/);
  });

  it('generates a unique nonce per request (no caching across requests)', async () => {
    const res1 = await middleware(makeReq('/login'));
    const res2 = await middleware(makeReq('/login'));
    const n1 = res1.headers.get('x-nonce');
    const n2 = res2.headers.get('x-nonce');
    expect(n1, 'x-nonce must be present on response').toBeTruthy();
    expect(n2).toBeTruthy();
    expect(n1).not.toBe(n2);
  });

  it('echoes the same nonce in the x-nonce header and inside the CSP', async () => {
    const res = await middleware(makeReq('/login'));
    const nonce = res.headers.get('x-nonce');
    expect(nonce).toBeTruthy();
    const csp = res.headers.get('Content-Security-Policy') ?? '';
    // The same nonce must appear in the CSP header so the browser can
    // match it against inline elements stamped with `nonce={nonce}`.
    expect(csp).toContain(`'nonce-${nonce}'`);
  });

  it('emits CSP on 401 responses for protected API routes', async () => {
    // /api/some-protected is staff-gated and not in PUBLIC_PATHS, so the
    // middleware short-circuits to apiUnauthorized(). The CSP must still
    // be present — a missing CSP on 401 is exactly the kind of edge that
    // lets an attacker observe the gap.
    const res = await middleware(makeReq('/api/some-protected'));
    expect(res.status).toBe(401);
    const csp = getCsp(res);
    expect(csp).toMatch(/^default-src 'self'/);
    expect(csp).toMatch(/script-src [^;]*'nonce-[^']+'/);
  });
});
