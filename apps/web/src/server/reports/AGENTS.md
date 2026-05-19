# AGENTS.md — Report server layer

> Server-side reporting for Gallium. Two report paths share this directory and
> the `runner.ts` data layer:
> 1. **Report Designer** — user-authored
>    `ReportCanvas` reports: a banded, JasperReports-like canvas.
> 2. **Legacy Handlebars** (`reports.service.ts`) — code/seed-defined system
>    reports via `report_template`. Kept as-is (SD-4); not user-facing.

## Structure

```
server/reports/
├── runner.ts               the query whitelist — the SAFE data layer both
│                           report paths bind to. No user SQL ever reaches
│                           Prisma; a data source is a registered query key.
├── definition.renderer.ts  ReportCanvas + query rows → HTML. Shared by the
│                           live preview route and the PDF worker job.
├── report-templates.ts     predefined ReportCanvas templates per data source
│                           ("start from template" — Report Designer).
├── reports.service.ts      legacy Handlebars path: report_template CRUD,
│                           renderReport (HTML), exportReport (CSV/XLSX).
└── queries/                one file per registered query key
    ├── beneficiary-list.ts
    ├── dms-stats.ts
    └── office-list.ts
```

## Public surface

- `runner.ts` — `runQuery(prisma, queryKey, params)` runs a whitelisted query;
  `listQueryKeys()` / `listQueryKeysWithColumns()` / `getQueryColumns(key)`
  expose the registry + each query's `ColumnMeta[]` (bindable columns) to the
  designer inspector and the AI suggester.
- `definition.renderer.ts` — `renderCanvas(prisma, canvas, opts?)` → HTML.
  Bands render in order: `title` once · `pageHeader`/`pageFooter` once (Puppeteer
  `@page` rules repeat them) · `detail` once per row of its `repeatsOver` data
  source · `summary` once. Variables/expressions evaluate via the **whitelist**
  evaluator in `@ga10/shared/report-canvas/expression` — no `eval`. All
  user-generated strings are HTML-escaped. A `subreport` element renders its
  referenced `report_definition` inline — **one level deep**, with a cycle
  guard seeded by `opts.definitionId` (SD-5). Static `ImageElement.assetKey`s
  resolve to the `/api/reports/assets/[key]` URL.
- `report-templates.ts` — `REPORT_TEMPLATES: ReportTemplate[]`, curated
  `ReportCanvas` objects; seeded as `report_definition` rows with `kind:'template'`.
- `reports.service.ts` — the legacy path: `listTemplates` / `getTemplate` /
  `createTemplate` / `renderReport` / `exportReport`.

## Conventions

- **Naming collision (intentional, distinct types):** `ReportTemplate` in
  `report-templates.ts` is a `ReportCanvas` preset; `ReportTemplate*` in
  `reports.service.ts` is the legacy Handlebars `report_template` row. They live
  in different files and never cross — keep them separate.
- New data source = a new file in `queries/` registered in `runner.ts` with a
  Zod params schema and a `columns: ColumnMeta[]` descriptor. Additive — no
  migration.
- The renderer is shared so preview and PDF never drift. Edit it once; both
  consumers (`/api/reports/definitions/[id]/preview`, the
  `report-render-definition` worker job) follow.

## Routes & jobs that consume this layer

- `GET  /api/reports/definitions/[id]/preview` — `renderCanvas` → HTML.
- `POST /api/reports/definitions/[id]/pdf` — enqueues the
  `report-render-definition` BullMQ job (Puppeteer renders the same HTML).
- `GET  /api/reports/templates` — `REPORT_TEMPLATES`.
- `POST /api/reports/ai/suggest-layout` — uses `getQueryColumns` to feed prompt
  P-RD-1.
- `POST /api/reports/assets` · `GET /api/reports/assets/[key]` — upload + serve
  static `ImageElement` images (MinIO `reports/assets/` prefix). The PDF worker
  inlines these as `data:` URIs; the HTML preview uses the served URL.

## Rules to follow when editing

- `.claude/rules/server-layer.md`, `data-layer.md`, `prisma.md`, `security.md`,
  `worker.md` (for the PDF job).

## Tests

- `*.test.ts` next to each module. `definition.renderer.test.ts` covers
  canvas+data → HTML round-trips (band repetition, `{{column}}` interpolation,
  variable/KPI evaluation, escaping). `runner.test.ts` covers the whitelist.
  Vitest, node environment, mocked Prisma.
