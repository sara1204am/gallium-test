# DMS module (Document Management)

Staff-facing document store: list/upload/preview/edit documents with virus-scan
status, plus a per-document detail page with download and soft-delete/restore.

## Layout

```
dms/
├── layout.tsx          Cookie gate (redirects to /login?next=/dms if no token)
├── page.tsx            RSC shell (breadcrumb + title) → <DmsListClient>
├── dms-list-client.tsx DataBrowser wiring: list, bulk delete, row actions,
│                       upload/preview/edit dialogs, file-card view
├── _browser-schema.tsx buildDmsColumns (name/category/size/scan/created)
└── [id]/page.tsx       Detail — download, delete/restore, scan-status badges
```

Shared leaves in `components/dms/` (`DmsUploadDialog`, `DmsPreviewDialog`,
`DmsEditDialog`, `DmsFileCard`). List/grid via `components/DataBrowser`.
Client API: `lib/api/dms.ts`. Delete confirm via `useConfirmDelete` +
`DeleteConfirmDialog`.

## Backend

- Service `server/services/dms.service.ts` (+ `dms-attachment.service.ts`,
  `sync-dms.service.ts`); repositories `dms.repository.ts`, `dms-chunk.repository.ts`.
- Prisma models: `dms`, `dms_version`, `dms_def`, `dms_log`, `dms_chunk`.
- API under `/api/dms/**`: list/create (`route.ts`), `[id]` (GET/PATCH/DELETE —
  read/update/soft-delete), `[id]/restore` (POST), `[id]/download` (presigned URL),
  `[id]/versions` (+ `[versionId]/download`), `[id]/parse`, `[id]/confirm`,
  `bulk` (bulk delete), `summary`.

## Conventions

- Upload/preview/edit use the dedicated `Dms*Dialog` components in
  `components/dms/` (not raw `AppDialog`); detail delete uses `window.confirm`.
- i18n: `useTranslations('dashboardPages')`, key prefix `dms.*`
  (errors under `dms.errors.*`, scan labels under `dms.scan*`).
- Scan status (CLEAN / INFECTED / PENDING) gates download; surface it in any new UI.
