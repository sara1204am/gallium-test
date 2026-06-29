# Offices module (`/admin/offices`)

Hierarchical office management. Tree is the primary data view; Map is complementary. Refactored 2026-06 — see `docs/superpowers/specs/2026-06-01-offices-refactor-design.md` and the `docs/superpowers/plans/2026-06-01-offices-phase*` plans for the full design and rationale.

## Structure

```
offices/
├── page.tsx                  # RSC shell: header (Add office, Trash link) + <OfficePageClient/>
├── office-page-client.tsx    # 'use client' — Tree/Map SelectButton toggle
├── office-tree-client.tsx    # Tree orchestrator: useQuery(['office-tree']) → useTreeState, composes the components below, wires create/delete/move mutations + DnD + toasts + confirmDialog
├── office-map-client.tsx     # 'use client' Leaflet map (loaded via next/dynamic ssr:false); sidebar + markers + popups
├── offices.css               # scoped tree/toolbar/row styles (design tokens, §4); class-name contract for e2e
├── [id]/page.tsx             # detail (stats via OfficeStats, hours, sub-offices, parent link, restore, audit history)
├── new/page.tsx              # create (FormPageShell + OfficeForm). EDIT has no route —
│                             # it's a controlled `<OfficeEditDialog>` opened from the tree
│                             # client + detail page (D2: route removed 2026-06-15).
├── trash/page.tsx + trash-client.tsx   # soft-deleted offices + restore
├── components/
│   ├── TreeSearch.tsx        # toolbar (search, / shortcut, count, collapse/expand all)
│   ├── TreeNode.tsx          # recursive row (class-name contract) + drag-and-drop
│   ├── TreeNodeActions.tsx   # PRMenu popup (Edit/Add child/Quick-add/View detail/Delete) + confirmDialog
│   ├── NodePreviewDialog.tsx # 480px preview on row click (canonical AppDialog @/components/ui/AppDialog)
│   └── QuickAddDialog.tsx    # 400px quick child create (canonical AppDialog @/components/ui/AppDialog)
└── hooks/
    ├── useTreeState.ts       # expand/collapse + client-side search (filteredIds, ancestor auto-expand, restore-on-clear)
    └── useTreeState.test.ts  # unit tests for the hook
```

Shared, cross-feature pieces live in `src/components/offices/`: `badges.tsx` (TypeBadge/CodeBadge/StatusBadge/StatusDot), `HoursDisplay.tsx`, `HoursEditor.tsx`, `IconPicker.tsx`, `SkeletonRows.tsx`, `OfficeStats.tsx`, `OfficeForm.tsx` (3-tab form), `OfficeEditDialog.tsx` (controlled edit dialog — there is no edit route), `OfficeRelations.tsx`, `office-types.ts` (OFFICE_TYPE_LABELS/OPTIONS, TYPE_COLORS, getOfficePath).

## Conventions

- **i18n:** `useTranslations('dashboardPages.offices.*')` is the module namespace for tree/detail/trash/preview/quick-add. The form/shells/breadcrumbs/map-status historically use top-level `offices.*` (partial duplication of `status*`). All strings via next-intl; run `pnpm --filter @ga10/web i18n:sync` after adding keys.
- **Client types:** import `OfficeType`/`OperatingHours`/`OfficeRow`/API fns from `@/lib/api/office` — NEVER import `@prisma/client` in client components (the client `OfficeType` is a local union mirroring the Prisma enum).
- **Server:** routes under `src/app/api/admin/offices/*` (+ AI under `src/app/api/ai/office-*`) → `withAuth`+Zod (`src/server/http/schemas/office.ts`) → `office.service.ts`/`office-ai.service.ts` → `office.repository.ts`. `office` audit writes are synchronous (`prisma-audit.ts`). `updatedAt` is `Float` (repo convention) — keep writing `Date.now()`.
- **e2e:** `apps/web/e2e/offices.spec.ts` selects on the class-name contract in `offices.css` (`.tree-row`, `.tr-toggle`, `.tr-action`, `.tree-search-input`, `.tree-filter-banner`, …). Dev server runs on port 3650 — set `E2E_BASE_URL=http://localhost:3650` (playwright.config defaults to 3000).

## Deferred / known

- Tree lazy-loading + Redis `office:tree` cache (`OFFICE_TREE_LAZY_THRESHOLD`) — not built (only needed >200 offices).
- Map marker clustering — optional, skipped.
- WebSocket `subscribe:office` — defined but dormant in the UI.
