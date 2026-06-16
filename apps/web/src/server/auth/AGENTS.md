# AGENTS.md — apps/web/src/server/auth

**SERVER-ONLY** — never imported from a `'use client'` file. Node.js crypto + `jose`.

> Identity primitives: JWT sign/verify, Casbin ACL, CSRF, cookies, and the
> staff-vs-portal audience split. The HTTP wrappers in `../http`
> (`withAuth` / `withPortalAuth`) compose these; route handlers rarely import
> from here directly.

## Audience split (the cross-token guard)

Staff (`jwt.ts`, `STAFF_AUD = 'staff'`) and portal (`portal-jwt.ts`,
`PORTAL_AUD = 'portal'`) tokens are signed with the **same** `JWT_SECRET_STAFF`
/ `JWT_SECRET_PORTAL` (with `JWT_SECRET` legacy fallback during Tier 1) and
different `aud`. `jwtVerify({ audience })` rejects the wrong audience, so a
portal cookie can never reach a staff route and vice versa.

## AUTH-006 — client-side idle logout

`IDLE_TIMEOUT_MIN` (default **15**) and `IDLE_WARNING_SEC` (default **60**) in
`.env` drive `useIdleTimeout` in `apps/web/src/hooks/useIdleTimeout.ts`. The
hook is mounted in the AppShell; after `IDLE_TIMEOUT_MIN` of inactivity it
fires `onWarning` (countdown modal) and after another `IDLE_WARNING_SEC` it
fires `onTimeout` (forced logout + redirect to `/login`). Server doesn't
enforce idle today — for that we'd need a `lastActivityAt` column on `user`
plus a heartbeat endpoint, deliberately out of scope.

## Critical files

- `jwt.ts` — `signAccessToken` / `signRefreshToken` / `verifyAccessToken` /
  `verifyRefreshToken` (HS256 via `jose`). Access claims carry `roles`,
  `officeIds`, `jti`, `iat`, `exp`.
- `portal-jwt.ts` — portal counterpart (`signPortalAccessToken` /
  `verifyPortalAccessToken`); claims carry `beneficiaryId`, `sessionVersion`,
  `otpVerifiedAt`.
- `acl.ts` — Casbin enforcer. Policies load from the `casbin_rule` Postgres
  table; `enforce(roles, obj, act)` and `enforceForUser(prisma, …)` (user-level
  grant/deny rows). `acl:reload` Redis pub/sub triggers an in-memory reload.
- `csrf.ts` — `verifyCsrf(req)`: double-submit `ga10_csrf` cookie vs
  `X-CSRF-Token` header, constant-time compare → `ForbiddenError`.
- `cookies.ts` / `portal-cookies.ts` — `COOKIE_NAMES`, cookie builders, and
  `generateCsrfToken`.
- `revocation.ts` — `revokeJti` / `isJtiRevoked` (Redis allow-list by `jti` for
  logout / kill-switch).
- `refresh.ts` — opaque DB-backed refresh token helpers (`generateOpaqueToken`,
  `hashToken`, `generateFamilyId`, `hashIp`).
- `recovery.ts` — passkey-recovery codes + recovery JWT (`generateRecoveryCodes`,
  `signRecoveryToken`, `verifyRecoveryToken`).
- `passkey.ts` — WebAuthn (`@simplewebauthn/server`) start/finish reg+auth +
  b64url/transport helpers.
- `office-scope.ts` — `resolveOfficeScope` / `narrowOfficeScope` (per-request
  office filtering).
- `rate-limit.ts` — login-specific limiters (`loginPerIp`, email/IP lockout).
  NOTE: distinct from `../http/rate-limit.ts`'s generic `consumeRateLimit`.
- `get-current-user.ts` — `getCurrentUser()` server-component helper (reads the
  cookie, returns a safe `CurrentUser` DTO).

## Talks to

Postgres (`casbin_rule`, `user`, `beneficiary`) via Prisma; Redis (jti
revocation, login limiters, `acl:reload`); no external services.

## Read first

- `.claude/rules/auth-acl.md`, `.claude/rules/security.md`
