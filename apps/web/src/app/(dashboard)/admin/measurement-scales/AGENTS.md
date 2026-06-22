# Measurement Scales module (`/admin/measurement-scales`)

Admin CRUD for outcome **measurement scales** and their **options** (sub-project D).
A scale is an ordered set of options (e.g. a Likert scale) that indicators reference
to interpret a raw measurement value.

## Structure

```
admin/measurement-scales/
├── AGENTS.md                 (this file)
├── page.tsx                  # RSC shell (getTranslations) + list
├── scales-list-client.tsx    # 'use client' — list + create/edit
└── [id]/
    ├── page.tsx              # RSC shell
    └── scale-detail-client.tsx   # detail + manage options
```

## Conventions

- **i18n:** namespaces `outcomes.scales`, `outcomes.scales.options`, `outcomes.common`.
  All strings via next-intl; keys exist in all 7 locales (real en/es; fr/de/it/pt/ar
  carry `[TODO]` English stubs).
- **Client data:** API fns from `@/lib/api/outcome`. Never raw `fetch()`, never import
  `@/server/*` / `@prisma/client` in a client file.
- **Server:** routes `src/app/api/admin/measurement-scales/*` (+ `/[id]/options` and
  `/[id]/options/[optionId]`) → `withAuth` (mutations default `csrf:true`) + Zod
  (`src/server/http/schemas/outcome.ts`, `.strict()`) → `outcome.service.ts` →
  `outcome.repository.ts`. The service enforces `outcome:*` read/write (Casbin)
  server-side. Scales referenced by an indicator are delete-restricted at the FK level.

## Rules to follow

`.claude/rules/server-layer.md`, `.claude/rules/prisma.md`,
`.claude/rules/react-patterns.md`, `.claude/rules/auth-acl.md`, `.claude/rules/i18n.md`.

## Open questions / future work

- fr/de/it/pt/ar translations are `[TODO]` stubs.
