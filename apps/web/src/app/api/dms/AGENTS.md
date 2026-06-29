# AGENTS.md — apps/web/src/app/api/dms

Document Management System: upload (presign + confirm), download, versioning, parsing, soft-delete/restore, and bulk operations. Every route is `withAuth`; most delegate to `dms.service` (the `[id]/parse` route is the exception — it enqueues `parseDocQueue` and touches `ctx.prisma.dms` directly).

## Routes

| Method | Path | Purpose |
|---|---|---|
| GET, POST | `/api/dms` | List documents / create (presign upload) |
| GET | `/api/dms/summary` | Aggregate counts/stats |
| POST | `/api/dms/bulk` | Bulk operations on documents |
| GET, PATCH, DELETE | `/api/dms/[id]` | Get / update metadata / soft-delete a document |
| POST | `/api/dms/[id]/confirm` | Confirm an upload completed |
| GET | `/api/dms/[id]/download` | Presigned download URL |
| POST | `/api/dms/[id]/parse` | Trigger document parsing/extraction |
| POST | `/api/dms/[id]/restore` | Restore a soft-deleted document |
| GET, POST | `/api/dms/[id]/versions` | List / add a new version |
| POST | `/api/dms/[id]/versions/[versionId]/confirm` | Confirm a version upload |
| GET | `/api/dms/[id]/versions/[versionId]/download` | Download a specific version |

## Notes

- Portal-facing document access is separate, under `/api/portal/dms/*` and `/api/portal/documents/*` (see `portal/AGENTS.md`).
