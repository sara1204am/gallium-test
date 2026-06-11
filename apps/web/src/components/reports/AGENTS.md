# reports — Report viewer UI

Single component `CustomReportRunner.tsx` exporting `CustomReportRunner({ definitionId })`.
Runs a published canvas-based report whose `queryKey` is `custom:<id>`. Consumed by
`app/(dashboard)/reports/reports-client.tsx` (the "Custom Reports" tab / `?runId=` deep
link).

## Behavior

- Fetches the report definition via `getDefinition` (`@/lib/api/report-definition`) and the
  underlying custom query (for its filters) via `useQueryDefinition`
  (`@/components/report-designer/datasource/useQueryBuilder`).
- If the query has filters, shows a parameter form; otherwise auto-runs once.
- Run = `GET /api/reports/definitions/[id]/preview` → renders returned HTML in an iframe via
  a Blob URL (revoked on re-run/unmount). Offers Print/PDF and an "Open Designer" link.
- Refuses to run unless `definition.status === 'published'`.

## Critical files

- `CustomReportRunner.tsx` — the runner (with local `FilterForm` helper).
