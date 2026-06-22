---
name: add-portal-page
description: "Use when adding a new page (or whole module) under the Beneficiary Portal at `/portal/*`. Triggers on 'add a portal page for X', 'expose Y to beneficiaries', 'new /portal/<module>'. Specific to Gallium: separate JWT audience (`aud:portal`), `withPortalAuth` middleware, portal-only CSS vars, portal UI kit (no PrimeReact), `claims.beneficiaryId` is the only acceptable source of beneficiary id."
---

# Add Portal Page

## When to Use

- Adding any new authenticated page under `apps/web/src/app/(portal)/portal/<route>/`.
- Adding a new portal module (page + API + service + nav).
- Auth routes (login, signup, forgot-password) follow the same skeleton but live under `(auth)/` — see `apps/web/src/app/(portal)/AGENTS.md` for the route inventory.

## Inputs

- Route path under `/portal` (e.g. `forms`, `documents/123`).
- Read-only or read/write? (writes need CSRF.)
- Required data: list shape, filters, pagination.
- Whether the page appears in the portal nav (header bar).

## Output

- `apps/web/src/app/(portal)/portal/<route>/page.tsx` (RSC by default; `'use client'` only when needed).
- Co-located `components/` for module-specific UI.
- `apps/web/src/app/api/portal/<route>/route.ts` for HTTP mutations and TanStack Query endpoints.
- `apps/web/src/server/services/portal-<route>.service.ts`.
- Optional nav entry in `apps/web/src/components/portal/PortalShell.tsx` (`NAV_LINKS`).
- New i18n keys under `portal.<route>`.
- Repository in `apps/web/src/server/repositories/portal-<route>.repository.ts` (Prisma data layer).

## Workflow

1. **Page** — `apps/web/src/app/(portal)/portal/<route>/page.tsx`. Server Component by default. If it needs data fetching, wrap in `withPortalAuth` server-side or call a `portal-<route>.service` directly from the RSC (preferred — see `portal-calendar.service.ts`).
   ```tsx
   // apps/web/src/app/(portal)/portal/<route>/page.tsx
   import { getTranslations } from 'next-intl/server';
   import { list<Module> } from '@/server/services/portal-<route>.service';
   import { requirePortalAuth } from '@/server/http/with-portal-auth';
   export const dynamic = 'force-dynamic';

   export default async function Portal<Route>Page() {
     const claims = await requirePortalAuth(/* NextRequest */);
     const items = await list<Module>(claims.beneficiaryId);
     const t = await getTranslations('portal.<route>');
     return <div>{/* render */}</div>;
   }
   ```
   For interactive UI, extract a `'use client'` co-located component and pass data as props (model: `apps/web/src/app/(portal)/portal/(app)/calendar/page.tsx`).
2. **Service** — `apps/web/src/server/services/portal-<route>.service.ts`. Receives `beneficiaryId` as the first arg (it comes from the verified JWT, never from URL/body). Calls the repository, throws `HttpError` subclasses. Model: `portal-calendar.service.ts`.
3. **Repository** — `apps/web/src/server/repositories/portal-<route>.repository.ts`. Pure Prisma queries scoped by `beneficiaryId`. Never call HTTP from here.
4. **API route** — only needed if the client needs TanStack Query mutations or polling. `apps/web/src/app/api/portal/<route>/route.ts`:
   ```ts
   import { withPortalAuth } from '@/server/http/with-portal-auth';
   export const GET = withPortalAuth(async ({ claims }) => {
     const items = await list<Module>(claims.beneficiaryId);
     return json(items);
   }, { csrf: false });
   ```
   Mutations (`POST`/`PUT`/`PATCH`/`DELETE`) leave `{ csrf: false }` OFF — `withPortalAuth` enforces double-submit CSRF by default. The client must echo `X-CSRF-Token: <portal_csrf cookie value>` (use `portalApi` from `@/lib/api/portal-client` which handles this).
5. **Client data fetching** — `useQuery` from TanStack Query via `portalApi.get('/api/portal/<route>', { query })`. See `apps/web/src/app/(portal)/portal/(app)/calendar/page.tsx` for the pattern.
6. **Nav** (only if it should appear in the header) — append to `NAV_LINKS` in `apps/web/src/components/portal/PortalShell.tsx:27`. The order in the array is the visual order.
7. **i18n** — add keys under `portal.<route>` (`title`, `description`, `emptyState`, `actions.<name>`, `messages.<name>`). Run `pnpm db:seed-i18n` to propagate into the `translation_*` tables. Always translate all 7 locales (en/es/fr/de/it/pt/ar).
8. **No manifest step needed** — `(portal)/portal/manifest.ts` does not exist; PWA registration is global in `apps/web/src/app/manifest.ts`.

## Project Conventions

- **`beneficiaryId` from JWT only** — `claims.beneficiaryId` is the sole source. Reject any design that passes it via URL or body.
- **Use portal UI kit** — `apps/web/src/components/portal/ui/` (`Card`, `Drawer`, `EmptyState`, `Skeleton`, `Field`, `Button`, `Icon`, etc.). Never import from `apps/web/src/components/forms/` (staff) or PrimeReact inside `(portal)`.
- **CSS vars only** — `var(--primary)`, `var(--fg-*)`, `var(--bg-*)`, `var(--border)`, `var(--r-*)`, `var(--pad-page)`. Never `--g-*` staff tokens.
- **Server Components by default** — `'use client'` only for state/effects/browser APIs. Co-locate in `<route>/_components/` or `<route>/components/`.
- **CSRF on all mutations** — clients must send `X-CSRF-Token` (managed by `portalApi`). Read endpoints pass `{ csrf: false }` explicitly.
- **Rate limits** — see `apps/web/src/app/api/portal/AGENTS.md` for the inventory of limits; add new ones in `apps/web/src/server/auth/rate-limit.ts`.
- **No cross-audience** — staff tokens (`aud:"staff"`) cannot pass `withPortalAuth`; portal tokens cannot pass `withAuth`. Do not import the wrong middleware.
- **No `any`** — types live in `@ga10/shared` or co-located interfaces.

## Reference

- Route group layout: `apps/web/src/app/(portal)/AGENTS.md`.
- Auth helper: `apps/web/src/server/http/with-portal-auth.ts`.
- Service pattern: `apps/web/src/server/services/portal-calendar.service.ts`.
- Reference page (interactive): `apps/web/src/app/(portal)/portal/(app)/calendar/page.tsx`.
- Reference route handler: `apps/web/src/app/api/portal/calendar/route.ts`.
- Portal UI kit: `apps/web/src/components/portal/AGENTS.md` + `apps/web/src/components/portal/ui/`.
- Nav: `apps/web/src/components/portal/PortalShell.tsx:27`.
- API inventory: `apps/web/src/app/api/portal/AGENTS.md`.
- Architecture decisions: `docs/adr/0042-beneficiary-portal-v2.md`.
