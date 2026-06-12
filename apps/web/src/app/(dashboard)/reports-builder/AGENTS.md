# Reports Builder module (Report Designer)

Authoring side of reports: a gallery of report definitions/templates plus a
full-page banded-canvas designer studio. This is the *design* counterpart to the
`reports` runner module. Routes are thin shells; all UI lives in
`components/report-designer/`.

## Layout

```
reports-builder/
├── page.tsx        RSC: gallery of report_definition rows (user reports +
│                   kind:'template'). Reads FEATURE_DYNAMIC_QUERY_BUILDER →
│                   <ReportGallery> (from components/report-designer/gallery).
└── [id]/page.tsx   RSC: full-page studio → <ReportDesignerClient id=...>
                    (banded canvas, @dnd-kit drag, text/table/chart bands).
```

UI lives in `components/report-designer/` (`ReportDesignerClient`, `gallery`).
Client API: `lib/api/report-designer.ts`, `lib/api/report-definition.ts`.

## Backend

- Service `server/services/report-definition.service.ts`; repository
  `report-definition.repository.ts`.
- Prisma models: `report_definition`, `report_definition_h` (history),
  `report_subreport`.
- API: served under `/api/reports/**` (e.g. `definitions`, `data-sources`,
  `query-builder`, `assets`, `ai`) — shared with the runner; no
  `/api/reports-builder` namespace.

## Conventions

- i18n: `getTranslations('reportDesigner.gallery')` in the gallery; the studio
  client carries its own `reportDesigner.*` keys. (Note: differs from the runner
  module's `dashboardPages.reports.*`.)
- Rebuild of the legacy primitive `reports-builder/[id]` on the Gallium stack
  (PrimeReact, Tailwind v4, next-intl, TanStack Query, @dnd-kit).
- Gated by `FEATURE_DYNAMIC_QUERY_BUILDER`.
