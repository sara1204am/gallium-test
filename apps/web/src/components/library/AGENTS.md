# Library — UI components (knowledge base)

All client UI for the staff-facing knowledge/resource library. The route shells
in `app/(dashboard)/library/` are thin; nearly everything lives here. See
`app/(dashboard)/library/AGENTS.md` for routes, backend services and the public
QuickLink security invariants.

## Keystone components

- `LibraryApp.tsx` — root client orchestrator for the list view. Owns TanStack
  Query fetch (`listLibrary`), URL-param state (search/types/statuses/categories/
  tags/starred/sort/sidebar), client-side derivation feeding the table vs. the
  sidebar facet counts, optimistic favorites, bulk delete + undo, CSV export
  (`papaparse`), offline-pinned path, and keyboard shortcuts. Wires
  `LibraryHeader`, `FilterSidebar`, `ResourceTable`/`ResourceGrid`,
  `BulkActionBar`, and the four store-driven modals.
- `LibraryItemClient.tsx` — root client component for the `[id]` detail page.
  Renders preview, edit form, scan status, progress, and lazy-loaded panels
  (`LibraryAIPanel`, `LibraryAskChat`, `LibraryVersionHistory`,
  `LibraryRelatedItems`, `LibraryAccessLog`). Gated by `featureAIPanel` /
  `featureOfflineAccess` flags passed from the RSC.

## Subdirectories

- `modals/` — overlay-driven CRUD modals (`AddResourceModal`,
  `EditResourceModal`, `DeleteModal`, `ResourceDetailModal` with prev/next
  navigation). Opened via the Zustand `useLibraryStore` (`@/store/library`),
  not the URL.
- `cells/` — table/grid cell renderers (`NameCell`, `StatusPill`, `FormatBadge`,
  `CategoryDot`, `TagsRow`, `StarButton`, `PopularityBar`).
- `ui/` — local primitives (`Modal`, `Field`, `TagField`, `Icon`, `Skeleton`,
  `EmptyState`).

## Other top-level components

List view: `LibraryHeader`, `FilterSidebar`, `ActiveFilterChips`, `SortDropdown`,
`ResourceTable`, `ResourceGrid`, `ResourceCard`, `BulkActionBar`. Detail view:
`LibraryEditForm`, `LibraryAssetPreview`, `LibraryScanStatus`,
`LibraryProgressTracker`, `LibraryCollapsible`, plus the lazy panels
(`LibraryAIPanel`, `LibraryAskChat`, `LibraryVersionHistory`,
`LibraryRelatedItems`, `LibraryAccessLog`).

## Modal pattern

- `ui/Modal.tsx` and `LibraryUploadDialog.tsx` / `LibraryTagPickerDialog.tsx`
  wrap `AppDialog` from `@/components/ui/AppDialog`. `ui/Modal` is
  **store/overlay-driven** (controlled by `visible` + `onHide`) — unlike the
  route-driven `components/modal/RouteModal` — so the detail modal can page
  prev/next without changing the URL.

## Data / API

- All client calls go through `@/lib/api/library` (do not `fetch('/api/...')`
  directly). Backs onto `/api/library/**`: list, `[id]` CRUD,
  publish/archive/favorite/quick-link/progress/log/related/stats/versions,
  `upload` (+ multipart), `suggest`, `link-metadata`.
- DB models referenced (via the API/services): `library`, `library_attachment`,
  `library_chunk`, `library_favorite`, `library_file_version`, `library_log`,
  `library_progress`, `library_upload_session`.

## Security-sensitive

- `QuickLinkToggle.tsx` enables/disables the **public** share link
  (`POST`/`DELETE /api/library/[id]/quick-link`). Only `published` items may be
  shared; the public `ql/[slug]` route + download endpoint enforce
  published-only, infected-file block, IP rate-limit and short-lived URLs —
  keep those invariants intact (see the route AGENTS.md).

## i18n

- Most components use the `dashboardPages` namespace (resource strings under
  `dashboardPages.library`). Specialized namespaces: `library.upload`
  (`LibraryUploadDialog`, upload flow), `quickLink` (`QuickLinkToggle`). All
  user-visible text goes through `useTranslations()` — no hardcoded strings.
