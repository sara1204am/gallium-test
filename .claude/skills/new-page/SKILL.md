---
description: Add a new page (route) to the Next.js App Router. Use when the user asks to add a new screen or feature page.
---

# New Page

## Inputs you must gather

- Path (e.g. `/beneficiaries/new`).
- Group (e.g. `(dashboard)` for protected, `(auth)` for public).
- Auth required? (default: yes).
- Server Component or `'use client'`? (default: server).
- i18n module key (e.g. `beneficiaries.new`).

## Steps

1. Create directory: `apps/web/src/app/(group)/path/`.
2. Create `page.tsx` from `_templates/page.template.tsx`.
3. Create `loading.tsx` and `error.tsx` (optional but recommended).
4. If page has client interactivity, create co-located `_components/` directory.
5. Add nav entry in `apps/web/src/components/layout/sidebar.tsx`.
6. Add translations: skill `add-translation-key` for `<module>.title`, `<module>.description`, etc.
7. Add E2E test: `apps/web/e2e/<module>.spec.ts`.
8. Run `pnpm typecheck` and `pnpm test`.

## Rules to apply

- `react-patterns.md`
- `i18n.md`
- `auth-acl.md` if protected
- `testing.md`

## For data pages (list + detail)

- List page: `DataBrowser` (`@/components/DataBrowser`) + TanStack Query.
- Detail page: `Ga10FormsRenderer` (`@/components/forms`) — a non-`form` `mode` for read-only display, `mode="form"` for edit.
- `loading.tsx`: PrimeReact `<Skeleton>` matching the page layout.
- `error.tsx`: Error Boundary fallback with retry button + i18n error message.

## Validation

- Page renders with auth (or shows login redirect).
- All visible text from `useTranslations`.
- No console errors.
