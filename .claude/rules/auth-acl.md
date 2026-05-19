---
paths:
  - "apps/web/src/server/auth/**/*.ts"
  - "apps/web/middleware.ts"
  - "apps/web/src/app/api/auth/login/**/*.ts"
  - "apps/web/src/app/api/auth/logout/**/*.ts"
  - "apps/web/src/app/api/auth/refresh/**/*.ts"
  - "apps/web/src/app/api/auth/me/**/*.ts"
  - "apps/web/src/app/api/auth/passkey/**/*.ts"
---

# Auth & ACL Rules

## Tokens

- JWT signed with HS256. Library: `jose`.
- Claims: `sub` (user id), `email`, `roles[]`, `officeIds[]`, `iat`, `exp`.
- Access token: 1d. Refresh token: 7d (separate cookie `zn45_refresh`, rotated on use).
- `JWT_SECRET` and `CSRF_SECRET` are validated at startup (≥32 chars).

## Cookies

- `zn45_token` — httpOnly, Secure (prod), SameSite=Lax, Path=/, Domain=`COOKIE_DOMAIN`.
- `zn45_refresh` — same as above, Path=/api/user.
- `zn45_csrf` — NOT httpOnly (client must read), SameSite=Lax. Random per-session.

## CSRF

- Mutation requests (POST/PUT/PATCH/DELETE) MUST include `X-CSRF-Token` header equal to the `zn45_csrf` cookie value.
- `withAuth(handler, { csrf: true })` enforces this. CSRF defaults to `true` for mutations, `false` for GET.

## Middleware

- Runs at the edge (`middleware.ts`).
- Checks presence of `zn45_token`. If absent on a protected route, redirect to `/login?next=<original>`.
- Does NOT verify signature at the edge (kept fast). Verification happens in `withAuth`.

## ACL (Casbin)

- Policies stored in `casbin_rule` table (managed by `casbin-prisma-adapter`).
- Loaded into memory at boot (`acl.init()`).
- Reload triggered by Redis pub/sub `acl:reload` channel.
- Check via `acl.enforce(user, resource, action)`.
- Resource patterns: `beneficiary`, `office:*`, `user:self`.

## Roles

- `superadmin`, `admin`, `editor`, `viewer`, `beneficiary` (portal), `auditor`.
- `withAuth(handler, { roles: ['admin'] })` quick-check; fine-grained via `acl.enforce` inside service.

## Offline Auth

- On successful login, encrypt credentials with Web Crypto API (AES-GCM with key derived from a session secret).
- Store in Dexie `offline_auth` table.
- On startup with no network, allow login if password matches stored hash. Issue a temporary JWT signed offline (NOT trusted by server until next sync).

## NEVER

- Never store JWT in `localStorage` or `sessionStorage`.
- Never expose refresh token to JS.
- Never accept the same JWT twice if `jti` is being used (Phase 4 hardening).
- Never bypass `withAuth` on a non-public route.
