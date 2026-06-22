import path from 'node:path';
import { withSerwist } from '@serwist/turbopack';
import { withSentryConfig } from '@sentry/nextjs';
import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // DEPLOY mode (BUILD-MODES.md): pin the workspace root for output file tracing
  // and allow opting out of standalone on Windows (symlink EPERM) via env flag.
  outputFileTracingRoot: path.join(process.cwd(), '..', '..'),
  output: process.env.NEXT_DISABLE_STANDALONE === '1' ? undefined : 'standalone',
  // Stable top-level option since Next 15.4; unchanged in Next 16.
  typedRoutes: true,
  // --- Next 16 opt-in features (wired, enable when piloted — see ADR 0010) ---
  // React Compiler (stable in 16): auto-memoizes components. `babel-plugin-
  // react-compiler` is already installed. Left OFF because it runs Babel on
  // every file, which materially slows dev/build — pilot + measure on a heavy
  // surface (reports canvas / form engine) before enabling app-wide.
  // reactCompiler: true,
  // Cache Components (PPR successor): opt-in caching + partial prerendering via
  // the 'use cache' directive. Intentionally OFF: it is incompatible with the
  // app-wide `export const dynamic = 'force-dynamic'` in the root layout. Adopt
  // per-module (convert read-mostly, non-personalized surfaces to 'use cache'
  // and drop the root force-dynamic) as a separate, staged effort.
  // cacheComponents: true,
  // jsdom (pulled in by isomorphic-dompurify on the server) reads CSS via
  // readFileSync(__dirname, ...) — bundling it breaks those paths. Externalise
  // both packages so Node resolves them from the real node_modules at runtime.
  // @anthropic-ai/sdk is loaded lazily via dynamic import only when AI_PROVIDER=anthropic.
  // Mark it external so the bundler does not attempt to bundle an uninstalled package.
  // Union: keep reports' server externals (pdfjs-dist + @napi-rs/canvas for PDF
  // rasterization) AND dev's barrel-import optimization.
  serverExternalPackages: ['jsdom', 'isomorphic-dompurify', 'bullmq', '@anthropic-ai/sdk', 'pdfjs-dist', '@napi-rs/canvas'],
  // Trim the dev/build module graph for barrel-heavy UI libs. Works with both
  // webpack and Turbopack. primereact is already imported per-component, so the
  // gain there is modest, but @dnd-kit and the icon set benefit.
  experimental: {
    optimizePackageImports: ['primereact', 'primeicons', '@dnd-kit/core', '@dnd-kit/sortable'],
    // React 19.2 View Transitions (animated route/element transitions). Opt-in
    // and experimental; enable + wrap navigations in React's <ViewTransition>
    // selectively. OFF for now to avoid interaction with the existing
    // nextjs-toploader navigation feedback — see ADR 0010.
    // viewTransition: true,
  },
  async headers() {
    // CRIT-4: only emit static headers here. The Content-Security-Policy
    // header is set by `apps/web/src/middleware.ts` with a per-request nonce —
    // see the `buildCsp` helper there. A static CSP cannot be used with
    // `strict-dynamic` + nonce (nonces are per-request, headers are static).
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(self), geolocation=(self)' },
        ],
      },
    ];
  },
};

// Handlebars note (Next 16 / Turbopack): the old webpack `ignoreWarnings` hook
// that silenced handlebars' `require.extensions` warning is gone — Turbopack
// does not emit that warning. The dev watch-loop workaround that excluded the
// generated `public/sw.js` from the file watcher is also obsolete: under
// @serwist/turbopack the service worker is compiled on demand by the Route
// Handler at `src/app/serwist/[path]/route.ts` and is NEVER written to public/,
// so there is no generated artifact for the watcher to chase.

// PWA / service worker (PWA-002). `withSerwist` from @serwist/turbopack only
// marks esbuild/esbuild-wasm (used by the SW route handler to bundle src/sw.ts)
// as server-external. The worker itself is served from `/serwist/sw.js` with a
// `Service-Worker-Allowed: /` header and registered client-side by
// <SerwistProvider> in `Providers.tsx`. The ENABLE_SW=0 kill switch now gates
// registration only (see layout.tsx → Providers `enableSw`).
const config = withSerwist(nextConfig);

// Sentry is descoped pre-MVP (OPEN_DECISIONS §M.H). Enable by setting SENTRY_ORG + SENTRY_PROJECT.
// @sentry/nextjs 10.x supports Next 16 + Turbopack natively (no webpack plugin).
const sentryEnabled = Boolean(process.env.SENTRY_ORG && process.env.SENTRY_PROJECT);
const sentryConfig = sentryEnabled
  ? withSentryConfig(withNextIntl(config), {
      org: process.env.SENTRY_ORG,
      project: process.env.SENTRY_PROJECT,
      silent: true,
      widenClientFileUpload: true,
      disableLogger: true,
      automaticVercelMonitors: false,
    })
  : withNextIntl(config);

export default sentryConfig;
