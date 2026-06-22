# Indicators module (`/admin/indicators`)

Admin CRUD for outcome **indicators** and their **field bindings** (sub-project D).
An indicator is a named metric (optionally tied to a measurement scale); a binding
links an indicator to a form field so that approving a form extracts a measurement.

## Structure

```
admin/indicators/
├── AGENTS.md                    (this file)
├── page.tsx                     # RSC shell (getTranslations) + list
├── indicators-list-client.tsx   # 'use client' — list + create/edit
└── [id]/
    ├── page.tsx                 # RSC shell
    └── indicator-detail-client.tsx  # detail + field bindings management
```

## Conventions

- **i18n:** namespaces `outcomes.indicators`, `outcomes.bindings`, `outcomes.common`.
  All strings via next-intl; keys exist in all 7 locales (real en/es; fr/de/it/pt/ar
  carry `[TODO]` English stubs).
- **Client data:** API fns from `@/lib/api/outcome` (indicators + bindings) and
  `@/lib/api/forms` (to pick the form field for a binding). Never raw `fetch()`,
  never import `@/server/*` / `@prisma/client` in a client file.
- **Server:** routes `src/app/api/admin/indicators/*` and
  `src/app/api/admin/indicator-bindings/*` → `withAuth` (mutations default `csrf:true`) +
  Zod (`src/server/http/schemas/outcome.ts`, `.strict()`) → `outcome.service.ts` →
  `outcome.repository.ts`. The service enforces `outcome:*` read/write via
  `requireOutcomeRead` / `requireOutcomeWrite` (Casbin) — authorization is server-side,
  not just hidden in the UI.
- **Extraction link:** bindings are consumed by `outcome-extraction.service.ts` on
  form approval (`form-approval.service.ts`) to write `measurement` rows.

## Rules to follow

`.claude/rules/server-layer.md`, `.claude/rules/prisma.md`,
`.claude/rules/react-patterns.md`, `.claude/rules/auth-acl.md`, `.claude/rules/i18n.md`.

## Open questions / future work

- fr/de/it/pt/ar translations are `[TODO]` stubs.
