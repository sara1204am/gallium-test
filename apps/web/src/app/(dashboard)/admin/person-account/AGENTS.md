# Person-account module (`/admin/person-account`)

Admin surface for **portal accounts** — the beneficiary self-service portal logins (magic-link + OTP, no password). Lets an admin list, search/filter, create, and suspend/reactivate the login a beneficiary uses to access the portal. One account is linked to one `beneficiary`.

## Structure

```
person-account/
├── page.tsx                     # RSC shell: breadcrumb + title/subtitle (adminPages.personAccount.*) + <PersonAccountClient/>
└── person-account-client.tsx    # 'use client' — owns EVERYTHING:
                                 #   search box + status filter (active/suspended), inline create form
                                 #   (beneficiaryId + email + phone), table (beneficiary/email/phone/status/
                                 #   lastAccess/actions), suspend/activate per row. No separate route pages.
```

**No AppDialog / modal here.** Create is an inline `showCreate` form toggled in the client; there is no `@modal` slot or `AppDialog`. State is plain `useState` (not RHF) — this is a small admin utility, not a forms-engine surface.

## Backend

- Routes (under `src/app/api/admin/person-account/`):
  - `GET /api/admin/person-account?q=&status=` — list (`adminList`).
  - `POST /api/admin/person-account` — create (`adminCreate`).
  - `PATCH /api/admin/person-account/[id]/status` — `{ status: 'active'|'suspended' }`.
- All routes gated `roles: [ROLES.ADMIN, ROLES.SUPER_ADMIN]` via `withAuth`; mutations require CSRF (`X-CSRF-Token`, read from `ga10_csrf` cookie).
- Service `src/server/services/person-account.service.ts` (`adminList` / `adminCreate`) → repository `src/server/repositories/person-account.repository.ts` → Prisma model `person_account` (related: `person_account_magic_link`, `person_account_otp`). Lock-email template at `src/server/mailer/templates/portal-account-locked.ts`.
- Note: this is the **admin** view. The beneficiary-detail-embedded variant lives at `src/app/api/admin/beneficiaries/[id]/portal-account`.

## Conventions

- **i18n:** `useTranslations('adminPages')`, keys under `personAccount.*` (`title`/`subtitle`/`columns.*`/`actions.*`/`form.*`/`errors.*`/`status*`).
- Client types are local interfaces (`PortalAccount`, `CreateForm`) — no `@prisma/client` import in the client.
