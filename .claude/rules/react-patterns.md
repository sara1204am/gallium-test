---
paths:
  - "apps/web/src/components/**/*.tsx"
  - "apps/web/src/app/**/*.tsx"
  - "apps/web/src/hooks/**/*.ts"
  - "apps/web/src/lib/**/*.ts"
---

# React Patterns

- Functional components only. No classes.
- Server Components by default. Add `'use client'` ONLY when needed (state, refs, browser APIs, event handlers).
- Co-locate feature components inside the route directory: `app/(dashboard)/beneficiaries/components/BeneficiaryCard.tsx`.
- Cross-feature components live in `src/components/`.
- One component per file. Named export. File name = component name.
- Hooks live in `src/hooks/` (cross-cutting) or co-located if feature-specific.
- Use `<Suspense>` + `loading.tsx` for streaming UI. Don't roll your own loading state when the route boundary covers it.
- Error boundaries via `error.tsx` per route segment.
- Lists need stable `key`. Never use array index unless the list is static and never reordered.
- Memoize expensive children with `React.memo`. Memoize callbacks with `useCallback` only when passed to memoized children.
- Forms use React Hook Form + Zod. Never raw `useState` for form fields.
- Data fetching from clients: `useQuery` (TanStack Query) via `dataRepository`.
- Data fetching from RSC: direct service call, never `fetch('/api/...')` (would bypass auth context).
