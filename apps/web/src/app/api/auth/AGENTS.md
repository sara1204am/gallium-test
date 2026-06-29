# AGENTS.md — apps/web/src/app/api/auth

Staff and portal authentication: credential login, signup, token refresh, password reset, passkeys (WebAuthn), and portal magic-link / OTP.

Most public auth routes use **no `withAuth` wrapper** (the session does not yet exist); they run their own logic and use the named limiters in `@/server/auth/rate-limit.ts`. Routes that act on an already-authenticated session use `withAuth`; portal-session routes use `withPortalAuth`.

## Core auth

| Method | Path | Guard | Service |
|---|---|---|---|
| POST | `/api/auth/login` | public | `auth.service` |
| POST | `/api/auth/signup` | public | `auth.service` |
| POST | `/api/auth/logout` | public | `auth.service` |
| GET | `/api/auth/me` | public (reads session) | `auth.service` |
| POST | `/api/auth/refresh` | public | `auth-refresh.service` |
| POST | `/api/auth/change-password` | `withAuth` | `user-profile.service` |
| POST | `/api/auth/forgot-password` | public | `password-reset.service` |
| POST | `/api/auth/reset-password` | public | `password-reset.service` |
| POST | `/api/auth/accept-invite` | public | `invite.service` |

## Passkeys / WebAuthn (`/api/auth/passkey/*`)

| Method | Path | Guard | Service |
|---|---|---|---|
| POST | `register/start` | `withAuth` | `passkey.service` |
| POST | `register/finish` | `withAuth` | `passkey.service` |
| POST | `authenticate/start` | public | `passkey.service` |
| POST | `authenticate/finish` | public | `passkey.service` |
| GET | `list` | `withAuth` | `passkey.service` |
| DELETE | `[id]` | `withAuth` | `passkey.service` |
| POST | `recovery-codes/generate` | `withAuth` | `passkey-recovery.service` |
| POST | `recovery/request-link` | public | `passkey-recovery.service` |
| GET | `recovery/verify/[token]` | public | `passkey-recovery.service` |
| POST | `recovery/use` | public | `passkey-recovery.service` |
| POST | `recovery/complete` | public | `passkey-recovery.service` |

## Step-up re-auth (`/api/auth/reauth/*`)

| Method | Path | Guard | Service |
|---|---|---|---|
| POST | `reauth` | `withAuth` | `reauth.service` |
| GET | `reauth/methods` | `withAuth` | `reauth.service` |
| POST | `reauth/passkey/start` | `withAuth` | `reauth.service` |

Dedicated `reauthPerUser` bucket (10 fails/h/user) so a fat-fingered confirm-modal password never consumes the login lockout.

## Portal session (`/api/auth/portal/*`)

| Method | Path | Guard | Service |
|---|---|---|---|
| POST | `magic-link` | public | `person-account.service` |
| POST | `verify` | public | `person-account.service` |
| POST | `otp/send` | `withPortalAuth` | `person-account.service` |
| POST | `otp/verify` | `withPortalAuth` | `person-account.service` |
| POST | `logout` | public | — |

## Notes

- Rate limiters: `loginPerIp`, `loginFailPerEmailIp`/`loginFailPerEmailGlobal`, `signupPerIp`, `forgotPasswordPerIp`/`forgotPasswordPerEmail`, `recoveryPerIp`/`recoveryLinkPerEmail`, `reauthPerUser`, `portalMagicLinkPerIp`/`portalMagicLinkPerEmail`, `portalOtpSendPerAccount` — all in `@/server/auth/rate-limit.ts`.
- Portal credential login / logout / signup / verification live under `/api/portal/*` (see `portal/AGENTS.md`); this group covers the staff side plus the portal magic-link/OTP flows.
