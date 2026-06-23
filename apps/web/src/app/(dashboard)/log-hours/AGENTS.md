# Log Hours module (`/log-hours`)

Standalone page for staff/volunteers to log an activity event (hours of work against a
beneficiary or service) outside the beneficiary detail workspace (sub-project A+B).
Thin wrapper around the shared activity-logging dialog.

## Structure

```
log-hours/
├── AGENTS.md            (this file)
├── page.tsx             # RSC shell (getTranslations)
└── log-hours-client.tsx # 'use client' — form, reuses the LogActivityDialog flow
```

The actual form/dialog lives in `src/components/beneficiaries/LogActivityDialog.tsx`
(shared with the beneficiary detail Hours tab).

## Conventions

- **i18n:** namespaces `logHours` (page chrome) and `case.logActivityDialog`
  (the shared dialog). All strings via next-intl; keys exist in all 7 locales
  (real en/es; fr/de/it/pt/ar carry `[TODO]` English stubs).
- **Client data:** API fns from `@/lib/api/docs-hours`. Never raw `fetch()`, never import
  `@/server/*` / `@prisma/client` in a client file.
- **Server:** POST `src/app/api/activity-events/route.ts` → `withAuth` (`csrf:true`) +
  Zod (`src/server/http/schemas/docs-hours.ts`, `.strict()`) → `activity-event.service.ts`.
  The `specialistId` is forced to `ctx.user.id` server-side (a caller can never log hours
  as someone else); beneficiary access is re-checked in the service.

## Rules to follow

`.claude/rules/server-layer.md`, `.claude/rules/react-patterns.md`,
`.claude/rules/auth-acl.md`, `.claude/rules/i18n.md`.

## Open questions / future work

- fr/de/it/pt/ar translations are `[TODO]` stubs.
