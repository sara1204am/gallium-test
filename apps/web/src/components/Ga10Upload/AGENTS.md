# Ga10Upload — file upload widget

Single component `Ga10Upload.tsx` exporting `Ga10Upload({ meta?, onDone? })` plus the
`UploadMeta` interface. Drag-and-drop / click-to-browse uploader for the DMS. Consumed by
`components/library/LibraryUploadDialog.tsx` (and the `useLibraryUpload` hook).

## Behavior

- Per-file flow: `initUpload` → presigned `PUT` via `XMLHttpRequest` (real progress) →
  `confirmUpload` (both from `@/lib/api/dms`). Returns `scanStatus` (CLEAN / INFECTED) per
  file.
- Concurrency capped at `MAX_CONCURRENT = 5`; size capped at `MAX_BYTES = 100 MB`.
- `confirmUploadWithRetry` retries once after 500 ms on 5xx / `upload_not_found` (MinIO HEAD
  lag).
- Queue side effects live in refs **outside** setState updaters on purpose — StrictMode /
  concurrent rendering can double-invoke updaters and would enqueue/PUT twice. Do not move
  `queueRef` pushes into a setState callback.

## Critical files

- `Ga10Upload.tsx` — the widget; inline `styles` object, no external CSS.
