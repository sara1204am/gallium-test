# AGENTS.md — apps/web/src/app/_auth

Shared building blocks for the **staff** authentication surface — the
unauthenticated screens that get a user a staff session: login, signup,
password recovery, and (via the same shell) invitation acceptance. The
beneficiary equivalent lives under `(portal)` and is documented there.

> Heads-up on placement: `_auth/` itself holds only the two server-side wrappers
> the auth routes share. The reusable UI kit (shell, fields, banners, icons)
> lives in `@/components/auth`, and the identity primitives (JWT, CSRF, ACL,
> cookies) live in `src/server/auth` (`src/server/auth/AGENTS.md`). This file
> documents the route surface and points at those two homes rather than
> duplicating them.

## What lives here

```
app/_auth/
├── AuthScreen.tsx   server wrapper shared by every auth route. Resolves the
│                    admin-configured login layout + branding from system
│                    settings, composes <BrandPanel>, and wraps children in
│                    <AuthShell> + <LoginConfigProvider> (from @/components/auth).
└── BackLink.tsx     "← Back to sign in" link (defaults href to /login).
```

### Sibling auth routes that consume `_auth`

| Route dir | Page | Uses |
|---|---|---|
| `login/` | `page.tsx` → `<AuthScreen>` + `<LoginForm>` (Suspense) | `AuthScreen` |
| `signup/` | `page.tsx` → `<AuthScreen backLink={<BackLink/>}>` + `<SignupForm>` | `AuthScreen`, `BackLink` |
| `auth/recover/` | request-reset, `use-code/`, and `[token]/` complete | own card layout (not `AuthScreen` yet) |

`login-form.tsx` / `signup-form.tsx` / the recover forms are `'use client'`
React-Hook-Form + Zod forms (schemas from `@ga10/shared`) that call
`@/lib/api/auth` (`login`, `me`, `logout`) + `getCsrfToken()`. `AuthScreen` is
the seam: change the shared shell once and all routes that use it follow.

## Conventions (verified against the code)

- **Staff JWT audience.** Staff access tokens carry `aud: "staff"`
  (`STAFF_AUD` in `src/server/auth/jwt.ts`), portal tokens `aud: "portal"`
  (`PORTAL_AUD` in `portal-jwt.ts`). `jwtVerify({ audience })` rejects the wrong
  audience, so a portal cookie can never pass a staff route or vice versa — the
  cross-token guard is symmetric. Staff tokens are HS256 via `jose`, signed with
  `JWT_SECRET_STAFF` (legacy `JWT_SECRET` fallback during the Tier-1 window).
- **Cookies.** Staff session is the `ga10_token` cookie (httpOnly), refreshed by
  the opaque DB-backed refresh flow; CSRF is the non-httpOnly `ga10_csrf` cookie.
  The home page double-checks `ga10_token` presence and redirects to `/login`.
- **CSRF.** Mutations send `X-CSRF-Token` equal to the `ga10_csrf` cookie;
  `withAuth` enforces the double-submit compare (`src/server/auth/csrf.ts`).
  `/api/auth/refresh` deliberately skips CSRF (no token to echo once the access
  JWT has expired) — it's protected by SameSite=Lax + httpOnly.
- **ACL is post-login.** Casbin (`src/server/auth/acl.ts`) is not exercised by
  these screens — they only mint the session. Resource-level `enforce(...)`
  happens inside services once the user is authenticated.
- **Session refresh + expiry UX.** The access token (~15 min) is silently
  rotated by the refresh-client; idle logout (`useIdleTimeout`, default 15 min)
  and the session-expired modal redirect back to `/login?reason=…`. The login
  form reads that `reason` param to render the eviction banner. (Details:
  `src/server/auth/AGENTS.md`, `.claude/rules/auth-acl.md`.)
- **Branding + i18n.** `AuthScreen` reads `getSystemLoginConfig` /
  `getSystemBranding` for the layout/logo/flags. All copy goes through
  `getTranslations('accessPages')` / `useTranslations('accessPages')`.

## Related rules

- `.claude/rules/auth-acl.md` — tokens, cookies, CSRF, middleware public paths, roles.
- `.claude/rules/security.md` — login rate-limit/lockout, password policy, redirect (`next`) validation, secret handling.

## Related skills

- No staff-auth scaffolding skill exists. `add-portal-page` covers the **portal**
  auth/app surface (different audience + wrappers) — use it only for `(portal)`,
  never to add staff screens. For a new staff auth route use `new-page` + the
  `AuthScreen` wrapper.

## Don't

- Don't read identity from anywhere but the verified JWT claims — never trust a
  URL/query/body for `userId`, `roles`, or `officeIds`.
- Don't mix audiences: a staff screen mints a `aud:"staff"` token only; never
  accept a portal token, and never reuse these wrappers under `(portal)`.
- Don't redefine the auth shell/fields here — reuse `@/components/auth` and the
  `AuthScreen` seam so every route stays consistent.
- Don't bypass `withAuth` / CSRF on the auth API routes, and don't follow an
  un-validated `next` redirect param (must be same-origin).
- Don't log credentials, tokens, or PII from the auth forms or their handlers.
- Don't hardcode strings — everything goes through `accessPages.*`.
