# ADR-0044: Next.js 16 + Turbopack Upgrade

**Date:** 2026-06-22
**Status:** Accepted
**Branch:** feat/next16-upgrade

## Context

`apps/web` ran Next.js 15.1 + React 19.0 on the App Router. We upgraded to the
latest stable line, **Next.js 16.2.9 + React 19.2.7**, and adopted **Turbopack
as the default bundler** (Next 16 makes it the default for `next dev` and
`next build`). The codebase was already well-prepared: async request APIs
(`cookies()`/`headers()`/`params`/`searchParams`) were migrated, linting is
Biome (no `next lint`), and there is no `next/image`/`next/font` usage. The real
work was bundler/plugin compatibility and a `next-intl` major bump. This ADR
records the decisions and the non-obvious traps Next 16 surfaced.

## Decisions

### Adopt Turbopack; drop the `webpack()` hook entirely

**Rationale:** Turbopack is the Next 16 default and ignores `next.config` `webpack()`
hooks (a `webpack()` hook with no `turbopack` config fails `next build`). The two
things our hook did are now unnecessary: Turbopack does not emit the handlebars
`require.extensions` warning, and the dev watch-loop workaround that excluded the
generated `public/sw.js` is obsolete because the service worker is no longer
written to `public/` (see below). Removing the hook gives 2–5× faster builds.

### Service worker: `@serwist/next` → `@serwist/turbopack`

**Rationale:** `@serwist/next` is webpack-based and cannot run under a Turbopack
build. `@serwist/turbopack` compiles `src/sw.ts` on demand via a **Route Handler**
at `src/app/serwist/[path]/route.ts` (`createSerwistRoute`), serving the worker
from `/serwist/sw.js`. The handler sets `Service-Worker-Allowed: /`, so the worker
registered from that sub-path still controls the whole origin; `<SerwistProvider>`
registers it with `scope: '/'`. `src/sw.ts` is unchanged (still injects
`self.__SW_MANIFEST`; default glob precaches `.next/static` + `public`). There is
no longer a static `public/sw.js` artifact, so `verify-sw.ts` validates the SW
*source* instead (the real bundle is checked by `next build`, which prerenders the
`force-static` route).

### Keep `middleware.ts` (Edge) instead of migrating to `proxy.ts`; move it into `src/`

**Rationale:** Next 16 deprecates `middleware.ts` in favor of `proxy.ts`, but
`proxy` runs on the **Node.js runtime only and cannot be configured**. Our edge
gate needs the **Edge runtime + `jose`/WebCrypto** for per-request JWT signature
verification and the CRIT-4 per-request CSP nonce, so we keep the `middleware.ts`
convention (Next prints a deprecation warning — expected). **Trap:** with a
`src/app` layout, Next 16 only registers middleware at `src/middleware.ts`, not at
the project root. Left at `apps/web/middleware.ts` the gate silently stopped
running (protected routes returned 200, no CSP/nonce). The file was moved to
`apps/web/src/middleware.ts`.

### Force `NODE_ENV=production` in the `build`/`start` scripts

**Rationale:** The shared `.env` hardcodes `NODE_ENV=development`, injected via
`dotenv`, so the "production" build was building with the **development React**.
Next 16's stricter static export turned this latent misconfiguration into a hard
failure: the `/_global-error` page crashed during prerender with
`Cannot read properties of null (reading 'useContext')` (the known Next 16 bug
[vercel/next.js#84994](https://github.com/vercel/next.js/issues/84994) —
`AppRouterContext` null via `next/link`, triggered by the dev React build). The
`build` and `start` scripts now prefix `NODE_ENV=production` (dotenv-cli does not
override a pre-set var), leaving `.env` untouched so `next dev` stays development.
This also fixes a latent bug where prod builds were never truly production.

### Root layout is `force-dynamic`

**Rationale:** The root layout reads the locale/timezone from cookies+headers
(next-intl cookie strategy, no `[locale]` routing) and `generateMetadata` reads
DB-backed branding — the whole app renders per-request, and ~523 pages were
already `force-dynamic`. Next 16 otherwise tries to statically prerender the few
public pages (login, `/auth/recover`, …) that transitively call
`getTranslations()`/`cookies()` and fails. `export const dynamic =
'force-dynamic'` on the root layout makes the real rendering model explicit and
covers every route (static pages dropped 122 → 28). **This is the main thing to
revisit when Cache Components / PPR are adopted** (see Deferred).

### `next-intl` v3 → v4

**Rationale:** Required for Next 16 / React 19.2. For this app it was nearly a
clean bump (it already used an explicit `NextIntlClientProvider` and a
`getRequestConfig` returning `locale`); the only code change was coercing a
nullable ICU argument to `''` (v4 tightened translation-value types).

### Storybook → `@storybook/nextjs-vite`

**Rationale:** The webpack-based `@storybook/nextjs` framework is incompatible with
the Turbopack-default app. Switched the framework in `.storybook/main.ts` +
`preview.ts`; `build-storybook` succeeds on the Vite builder.

### `after()` adopted as a reference

**Rationale:** Next 16 stabilized `import { after } from 'next/server'`. The portal
account delete-request route now enqueues its non-critical confirmation email
inside `after()`, moving the Redis/BullMQ round-trip off the response's critical
path (behavior unchanged).

## Deferred / opt-in (wired, not enabled)

- **Cache Components / PPR** (`cacheComponents: true`, `'use cache'`): incompatible
  with the root `force-dynamic`. Adopt per-module — convert read-mostly,
  non-personalized surfaces to `'use cache'` and drop the root force-dynamic — as
  a separate staged effort. Commented in `next.config.ts`.
- **React Compiler** (`reactCompiler: true`): `babel-plugin-react-compiler` is
  installed, but it runs Babel on every file and materially slows dev/build.
  Pilot + measure on a heavy surface (reports canvas / form engine) before
  enabling app-wide. Commented in `next.config.ts`.
- **View Transitions** (`experimental.viewTransition` + React `<ViewTransition>`):
  experimental; may interact with the existing `nextjs-toploader` navigation
  feedback. Commented in `next.config.ts`.
- **`next/form`**: no honest candidate — the app uses controlled-input + debounce
  + `router.replace` for search and RHF+Zod for data entry. Introduce with a
  future server-rendered search-results route that reads `searchParams`.
- **`proxy.ts` migration**: blocked by the Edge-runtime requirement above; revisit
  when Next ships Edge support for `proxy`.

## Consequences

- Clean Turbopack production build: standalone output, SW SSG at `/serwist/sw.js`,
  middleware (proxy) active, `verify-sw` passing. Monorepo typecheck, Biome, and
  2429 unit tests pass; the worker app builds unchanged.
- One non-fatal Turbopack NFT warning remains (`next.config.ts` traced via
  `translations/bootstrap.service.ts` → `rerun-bootstrap` route); it does not fail
  the build. Follow-up: scope the filesystem access in that import chain.
- The ioredis `pnpm.overrides` pin still resolves to a single 5.10.1.
- Verification performed: monorepo typecheck, Biome, 2429 unit tests, worker
  build, dev runtime (auth redirect + CSP nonce + SW + i18n), and a production
  **standalone** smoke (`node .next/standalone/apps/web/server.js`) — `/login`
  200 with CSP nonce, `/beneficiaries` 307, `/serwist/sw.js` 200, `/api/health`
  200.
- Deployment notes surfaced by Next 16: (a) `next start` does NOT serve an
  `output: 'standalone'` build (it now warns) — run `node
  .next/standalone/apps/web/server.js` (copy `.next/static` + `public` next to
  it). (b) The app's own env contract requires `COOKIE_SECURE=true`,
  `TRUST_PROXY=true`, and `SMTP_HOST` in production (enforced by
  `src/server/env.ts` via the instrumentation hook); the dev `.env` omits the
  first two, so a prod-mode run must supply them. These are pre-existing app
  guards, not upgrade regressions.
