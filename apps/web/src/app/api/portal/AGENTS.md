# AGENTS.md — apps/web/src/app/api/portal

All Beneficiary Portal v2 REST endpoints. Every Route Handler here uses `withPortalAuth` (authenticated) or has its own public guard.

## Auth pattern

Protected routes wrap their handler with `withPortalAuth`:

```ts
export const POST = withPortalAuth(async ({ req, claims, params }) => { ... });
```

`withPortalAuth` (at `src/server/http/with-portal-auth.ts`):
1. Reads `portal_access` cookie; verifies JWT (`aud: "portal"`, HS256).
2. Detects v2 tokens (`sub === beneficiaryId`) vs legacy v1 tokens and validates accordingly.
3. Checks `beneficiary.status`, `softDelete`, `lockedUntil`, and `sessionVersion` watermark.
4. For mutations (POST/PUT/PATCH/DELETE), enforces double-submit CSRF: `X-CSRF-Token` header must equal the `portal_csrf` cookie value (timing-safe comparison).
5. Populates `ctx.user` with `roles: ['portal']` and `officeIds: []`.

**Cross-tenant guard:** `beneficiaryId` comes exclusively from `claims.beneficiaryId` (the JWT). Never trust a `beneficiaryId` from URL params or request body for data-scoping.

## Endpoint inventory

### Auth (public — no `withPortalAuth`)

| Method | Path | Rate limit | Purpose |
|---|---|---|---|
| POST | `/api/portal/login` | 10/15min per IP+username | Credential login; sets `portal_access` + `portal_csrf` cookies |
| POST | `/api/portal/logout` | — | Clears cookies; accepts expired tokens gracefully |
| POST | `/api/portal/signup` | 5/hr/IP | Self-registration; sends verification email |
| POST | `/api/portal/signup-with-invitation` | 5/hr/IP (shared signup bucket) | Accept staff invitation + set password |
| POST | `/api/portal/verify-email` | 10/15min/IP | Consume email-verification token |
| POST | `/api/portal/resend-verification` | 1/5min/email | Resend verification email |
| POST | `/api/portal/forgot-password` | 3/hr/email | Request password-reset email |
| POST | `/api/portal/reset-password` | 5/hr/IP | Consume reset token + set new password |

### Account

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/api/portal/me` | JWT | Current beneficiary profile |
| PATCH | `/api/portal/profile` | JWT + CSRF | Update personal/contact/address fields |
| POST | `/api/portal/change-password` | JWT + CSRF | Change password (rate: 5/hr/beneficiaryId) |
| GET | `/api/portal/security/sessions` | JWT | List active sessions |
| DELETE | `/api/portal/security/sessions/[id]` | JWT + CSRF | Revoke a session |
| POST | `/api/portal/account/data-export` | JWT + CSRF | Request GDPR data export |
| POST | `/api/portal/account/delete-request` | JWT + CSRF | Request account deletion |

### Settings

| Method | Path | Auth | Purpose |
|---|---|---|---|
| PATCH | `/api/portal/settings/appearance` | JWT + CSRF | Save theme preference |
| PATCH | `/api/portal/settings/notifications` | JWT + CSRF | Save notification preferences |

### Onboarding

| Method | Path | Auth | Purpose |
|---|---|---|---|
| POST | `/api/portal/onboarding/complete` | JWT + CSRF | Mark onboarding complete; stamps `onboardingCompletedAt` |

### Modules (all require JWT + CSRF for mutations)

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/portal/dashboard` | Dashboard summary data |
| GET | `/api/portal/forms` | List assigned forms |
| GET | `/api/portal/forms/[id]` | Form detail |
| PUT | `/api/portal/forms/[id]/draft` | Save draft submission |
| POST | `/api/portal/forms/[id]/submit` | Submit form |
| GET | `/api/portal/documents` | List beneficiary documents |
| POST | `/api/portal/documents` | Upload document (metadata; CSRF) |
| GET | `/api/portal/documents/[id]` | Document detail |
| DELETE | `/api/portal/documents/[id]` | Delete own document |
| GET | `/api/portal/dms` | List own DMS index (OTP required, no CSRF) |
| GET | `/api/portal/dms/[id]` | Presigned DMS file download (OTP required) |
| GET | `/api/portal/library` | List library items |
| GET | `/api/portal/library/[id]` | Library item detail |
| POST | `/api/portal/library/[id]/favorite` | Toggle favorite |
| GET | `/api/portal/calendar` | List appointments |
| GET | `/api/portal/calendar/[id]` | Appointment detail |
| GET | `/api/portal/certificates` | List issued certificates |
| GET | `/api/portal/certificates/[id]` | Certificate detail |
| GET | `/api/portal/help/faqs` | FAQ list |
| GET | `/api/portal/help/tickets` | Support ticket list |
| POST | `/api/portal/help/tickets` | Open new ticket |
| GET | `/api/portal/help/tickets/[id]` | Ticket detail |
| POST | `/api/portal/help/tickets/[id]/reply` | Reply to ticket |
| POST | `/api/portal/help/tickets/[id]/close` | Close ticket |
| GET | `/api/portal/notifications` | Notification list |
| GET | `/api/portal/notifications/unread-count` | Unread count (polling) |
| PATCH | `/api/portal/notifications/[id]` | Mark single notification read |
| POST | `/api/portal/notifications/read-all` | Mark all read |

### AI assistant

| Method | Path | Auth | Rate limit | Purpose |
|---|---|---|---|---|
| POST | `/api/portal/assistant/chat` | JWT + CSRF | 30/hr/beneficiaryId | Read-only AI Q&A |
| POST | `/api/portal/assistant/feedback` | JWT + CSRF | — | Thumbs up/down on a log entry |

## Rate limits summary

All portal v2 rate limiters live in `src/server/auth/rate-limit.ts` under the "Portal v2 auth" section. Key thresholds:

| Endpoint group | Limit |
|---|---|
| Login | 10 / 15 min / (IP + username) |
| Signup | 5 / hr / IP |
| Verify email | 10 / 15 min / IP |
| Resend verification | 1 / 5 min / email |
| Forgot password | 3 / hr / email |
| Reset password | 5 / hr / IP |
| Change password | 5 / hr / beneficiaryId |
| Assistant chat | 30 / hr / beneficiaryId |

## Adding a new endpoint

1. Create `src/app/api/portal/<path>/route.ts`.
2. Wrap with `withPortalAuth` (or write a public guard for unauthenticated flows).
3. Validate input with Zod; import schema from `@ga10/shared` or `src/server/http/schemas/`.
4. Call a portal service (`src/server/services/portal-*.service.ts`). Never query Prisma directly from the route handler.
5. Add a rate limiter in `src/server/auth/rate-limit.ts` if the endpoint is abuse-prone.
6. Add the endpoint to the inventory table above.
