# dms — Document store UI

PrimeReact-based UI pieces for the document management store (`/dms` route + the beneficiary Documents tab). All API access goes through `@/lib/api/dms`.

## Files

- `DmsUploadDialog.tsx` — upload wizard: dropzone, metadata (name/description/category/tags), entity binding (beneficiary/office search-as-you-type). Three-step flow `initUpload → PUT (XHR progress) → confirmUpload` (with transient-retry). Honors `lockEntity` to pin the binding.
- `DmsEditDialog.tsx` — edit metadata + optionally upload a new version (`initVersionUpload → PUT → confirmVersionUpload`).
- `DmsPreviewDialog.tsx` — Details/History tabbed preview (PDF iframe / image / unsupported fallback). Lazy-loads presigned download URLs and version history.
- `DmsFileCard.tsx` — grid card with checkbox, lazy thumbnail (IntersectionObserver-gated presigned URL), tags, scan-status tag, hover actions.

## Consumers

`app/(dashboard)/dms/dms-list-client.tsx` and `app/(dashboard)/beneficiaries/[id]/tabs/DocumentsTab.tsx`.

## Notes

- Dialogs wrap `@/components/ui/AppDialog`. i18n namespace: `dashboardPages.dms`.
- Upload metadata schema (`dmsUploadMetadataSchema`, `dmsTagsSchema`) comes from `@ga10/shared`.
- Thumbnails/previews use `<img>` deliberately (short-TTL presigned MinIO URLs) with biome-ignore comments.
