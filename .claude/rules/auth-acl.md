---
paths:
  - "apps/web/src/server/auth/**/*.ts"
  - "apps/web/src/middleware.ts"
  - "apps/web/src/app/api/auth/login/**/*.ts"
  - "apps/web/src/app/api/auth/logout/**/*.ts"
  - "apps/web/src/app/api/auth/refresh/**/*.ts"
  - "apps/web/src/app/api/auth/me/**/*.ts"
  - "apps/web/src/app/api/auth/passkey/**/*.ts"
---

# Auth & ACL Rules

## Tokens

- JWT signed with HS256. Library: `jose`.
- Claims: `sub` (user id), `email`, `roles[]`, `officeIds[]`, `iat`, `exp`, `jti`, `aud`.
- **Access token (staff)**: 15 min (`ACCESS_TOKEN_TTL_SEC`, default 900) — silently rotated by the opaque DB-backed refresh flow (`authedFetch` in `lib/auth/refresh-client.ts` + `call` in `lib/api/client.ts`). Coalesced by an in-flight `refreshing` promise.
- **Access token (portal)**: 8 h (`JWT_EXPIRES_IN`, MIN-2 ADR-lite at `portal-jwt.ts:11-49`).
- **Refresh token (staff)**: 30 d opaque, DB-backed, single-use rotation with family revocation on reuse detection. **Concurrent rotation does NOT cascade** — a "lost the race" attempt mints a sibling token in the same family (see `auth-refresh.service.ts:148-178`).
- Secrets: prefer `JWT_SECRET_STAFF` / `JWT_SECRET_PORTAL` (IMP-3, Tier 1 deprecation in Q3 2026); `JWT_SECRET` is the legacy fallback. The middleware TODO at `apps/web/src/middleware.ts:148` still uses legacy only — follow up before removing the fallback.
- `JWT_SECRET` validated at startup (≥32 chars).

## Cookies

- `ga10_token` — httpOnly, Secure (prod), SameSite=Lax, Path=/, Domain=`COOKIE_DOMAIN`. **Cleared on any 401 from `/api/auth/refresh`** so the browser doesn't keep presenting dead tokens (see `app/api/auth/refresh/route.ts:67-77`).
- `ga10_refresh` — same as above, Path=/api/auth. Cleared on the same trigger.
- `ga10_csrf` — NOT httpOnly (client must read), SameSite=Lax. Random per-session. Cleared on the same trigger.
- `ga10_portal_token` / `ga10_portal_csrf` — portal counterpart.

## CSRF

- Mutation requests (POST/PUT/PATCH/DELETE) MUST include `X-CSRF-Token` header equal to the `ga10_csrf` cookie value.
- `withAuth(handler, { csrf: true })` enforces this. CSRF defaults to `true` for mutations, `false` for GET. The `/api/auth/refresh` route deliberately does NOT require CSRF (no token to echo when the access JWT has just expired); it's protected by SameSite=Lax + the httpOnly cookie.

## Middleware

- Runs at the edge (`middleware.ts`).
- Verifies JWT signature (HS256) and audience; if absent/invalid on a protected route, returns 401 for `/api/*` or redirects to `/login?next=<original>` for pages.
- Public paths: `/login`, `/signup`, `/forgot-password`, `/reset-password`, `/invitation`, `/auth/recover`, the public staff auth API surface, the QuickLink library surface, and the equivalent portal pages + APIs.
- Per-request CSP nonce (CRIT-4) is generated here and forwarded as `x-nonce` for Server Components.

## Session-expiry UX (AUTH-006 + AUTH-007)

- Centralized in `apps/web/src/lib/auth/session-expired.ts` (`notifySessionExpired`).
  Both the data-layer `authedFetch` and the generic `call()` call it so the
  `SessionExpiredModal` opens consistently + the connectivity store flips to
  `session_expired`.
- The login form (`app/login/login-form.tsx`) checks `useConnectivityStore` before
  calling `me()`, so the "already signed in" banner is suppressed on
  auto-logout (cookies were cleared server-side by the refresh route).
- Idle logout (AUTH-006): `useIdleTimeout` in `AppShell` counts inactivity
  (default 15 min, `IDLE_TIMEOUT_MIN`) → countdown modal (`IDLE_WARNING_SEC`,
  default 60 s) → forced logout. Server-side enforcement is out of scope
  for v1.

## ACL (Casbin)

- Policies stored in `casbin_rule` table (managed by `casbin-prisma-adapter`).
- Loaded into memory at boot (`acl.init()`).
- Reload triggered by Redis pub/sub `acl:reload` channel.
- Check via `acl.enforce(user, resource, action)`.
- Resource patterns: `beneficiary`, `office:*`, `user:self`, `data_import:<entityType>`.

## Roles

- `super_admin`, `admin`, `editor`, `viewer`, `auditor`, plus the implicit
  `portal` role for beneficiary sessions.
- `withAuth(handler, { roles: ['admin'] })` quick-check; `super_admin` is a
  hard bypass (see `with-auth.ts:122`). Fine-grained via `acl.enforce` inside
  the service.

## Offline Auth

- Sync engine outbox queues writes while offline (Dexie). The opaque refresh
  token is NOT stored offline — on next online tick the engine triggers a
  silent refresh; if the refresh token is also gone, the session is over.

## NEVER

- Never store JWT in `localStorage` or `sessionStorage`.
- Never expose the opaque refresh token to JS (it's httpOnly).
- Never cascade-revoke a family on a benign concurrent rotation — see the
  fix at `auth-refresh.service.ts:148-178` (mints a sibling instead).
- Never bypass `withAuth` on a non-public route.
- Never serve the "already signed in" banner after `session_expired` was
  set (cookies are cleared, the form should show a fresh login).
