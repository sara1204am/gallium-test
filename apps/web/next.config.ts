import path from 'node:path';
import type { NextConfig } from 'next';
import withSerwist from '@serwist/next';
import { withSentryConfig } from '@sentry/nextjs';
import createNextIntlPlugin from 'next-intl/plugin';

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // DEPLOY mode (BUILD-MODES.md): pin the workspace root for output file tracing
  // and allow opting out of standalone on Windows (symlink EPERM) via env flag.
  outputFileTracingRoot: path.join(process.cwd(), '..', '..'),
  output: process.env.NEXT_DISABLE_STANDALONE === '1' ? undefined : 'standalone',
  // Moved out of `experimental.typedRoutes` per Next 15.4 deprecation notice.
  typedRoutes: true,
  // jsdom (pulled in by isomorphic-dompurify on the server) reads CSS via
  // readFileSync(__dirname, ...) — bundling it breaks those paths. Externalise
  // both packages so Node resolves them from the real node_modules at runtime.
  // @anthropic-ai/sdk is loaded lazily via dynamic import only when AI_PROVIDER=anthropic.
  // Mark it external so webpack does not attempt to bundle an uninstalled package.
  // Union: keep reports' server externals (pdfjs-dist + @napi-rs/canvas for PDF
  // rasterization) AND dev's barrel-import optimization.
  serverExternalPackages: ['jsdom', 'isomorphic-dompurify', 'bullmq', '@anthropic-ai/sdk', 'pdfjs-dist', '@napi-rs/canvas'],
  // Trim the dev/build module graph for barrel-heavy UI libs. Works with both
  // webpack and Turbopack. primereact is already imported per-component, so the
  // gain there is modest, but @dnd-kit and the icon set benefit.
  experimental: {
    optimizePackageImports: ['primereact', 'primeicons', '@dnd-kit/core', '@dnd-kit/sortable'],
  },
  // Handlebars (used by reports.service.ts via templating) emits a
  // `require.extensions is not supported by webpack` warning because its CJS
  // entry probes Node's legacy require hooks. The warning is benign — runtime
  // behaviour is unaffected — but it floods the dev console on every reload.
  webpack: (config, { dev }) => {
    config.ignoreWarnings = [
      ...(config.ignoreWarnings ?? []),
      { module: /handlebars\/lib\/index\.js$/, message: /require\.extensions/ },
    ];
    // Serwist regenerates its output (`swDest: public/sw.js` + precache chunks)
    // on EVERY dev compilation. The dev file-watcher then sees that write and
    // schedules another compile, which makes Serwist regenerate the worker
    // again — an infinite recompile loop where `/login` never settles (the
    // console just spams `✓ Compiled in … (N modules)`). Exclude the generated
    // worker from the watcher to break the cycle, while keeping the service
    // worker enabled in dev (REQ-PWA-6). We replace Next's default `ignored`
    // RegExp with its glob-string equivalent (node_modules/.git/.next) so
    // directory pruning is preserved, plus the Serwist outputs.
    if (dev) {
      config.watchOptions = {
        ...config.watchOptions,
        ignored: [
          '**/node_modules/**',
          '**/.git/**',
          '**/.next/**',
          '**/public/sw.js',
          '**/public/sw.js.map',
          '**/public/swe-worker-*.js',
        ],
      };
    }
    return config;
  },
  async headers() {
    // CRIT-4: only emit static headers here. The Content-Security-Policy
    // header is set by `apps/web/middleware.ts` with a per-request nonce —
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

// PWA / service worker (PWA-002). Enabled by default in every environment,
// including development, so the offline/sync engine and PWA features can be
// exercised locally with no env change (REQ-PWA-6). The only opt-out is the
// `ENABLE_SW=0` kill switch documented in the F3 rollback section.
const enableSw = process.env.ENABLE_SW !== '0';
const config = enableSw
  ? withSerwist({
      swSrc: 'src/sw.ts',
      swDest: 'public/sw.js',
      // Register in dev as well — the only opt-out is ENABLE_SW=0.
      disable: false,
    })(nextConfig)
  : nextConfig;

// Sentry is descoped pre-MVP (OPEN_DECISIONS §M.H). Enable by setting SENTRY_ORG + SENTRY_PROJECT.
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
