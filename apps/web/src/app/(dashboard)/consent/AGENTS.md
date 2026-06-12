# Consent module (staff consent gate)

Full-screen gate that forces staff to accept the active staff agreement before
reaching the dashboard. Reached via `?next=` redirect; if there is no active
agreement the gate redirects straight through.

## Layout

```
consent/
├── page.tsx          RSC: resolves ?next, loads the active staff agreement
│                     (getActiveStaffAgreementService) + branding logo, passes a
│                     trimmed DTO to the client. Redirects to `next` if nothing
│                     to accept.
└── consent-client.tsx  Gate UI — language switcher across agreement
                       translations, sanitized HTML body (Prose), Accept /
                       Decline. Accept → POST /api/user/consent/accept then
                       refetch ['me']; Decline → logout → /login?reason=consent.
```

Shared leaves in `components/consent/` (`ui`, `lib`). Client API:
`acceptStaffConsent` in `lib/api/user.ts`, `logout` in `lib/api/auth.ts`.

## Backend

- Service `server/services/consent.service.ts` (+ `consent-ai.service.ts` for the
  admin authoring side, not this gate); repository `consent.repository.ts`;
  branding via `system-settings.service.ts`.
- Prisma models: `consent_agreement`, `consent_translation`, `consent_acceptance`.
- Endpoint owned: `POST /api/user/consent/accept`. Agreement authoring/CRUD lives
  under `/api/admin/consent/**` (admin module, not here).

## Conventions

- No `AppDialog` — this is a full-page gate, not a modal.
- i18n: `useTranslations('consent')`, key prefix `gate.*`.
- Agreement body is server-trusted HTML; the client sanitizes/renders via `Prose`.
- The legacy `consent_style` table is gone; styling comes from global branding.
