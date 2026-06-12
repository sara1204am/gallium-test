# RecentItems — recent items widget

Single component `RecentItems.tsx` exporting `RecentItems({ emptyMessage?, clearLabel?,
itemsLabel? })`. Lists the last 5 visited entities (icon + label + module + chevron link)
with a "clear all" button; shows an empty state when there are none.

Reads from the `useRecentItems` hook (`@/hooks/useRecentItems`), which is the shared store.
Other modules feed the list via that hook's `trackRecentItem` (e.g.
`app/(dashboard)/beneficiaries/[id]/page.tsx`,
`app/(dashboard)/admin/offices/[id]/page.tsx`). The in-file `MODULE_ICONS` map picks a
`pi pi-*` icon per module key (falls back to `pi pi-link`).

This presentational component currently has no direct importers; labels are injected by the
caller so copy stays i18n-able from the parent.

## Critical files

- `RecentItems.tsx` — the whole widget.
