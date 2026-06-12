# Library module (knowledge base)

Staff-facing knowledge/resource library plus a public QuickLink share route.
The route is a thin shell; nearly all UI lives in `components/library/`.

## Layout

```
library/
├── page.tsx             RSC shell (force-dynamic) → <Suspense><LibraryApp/></Suspense>
│                        LibraryApp renders its own sticky header + toolbar
├── [id]/page.tsx        RSC: verifies JWT cookie, builds ctx, getItem(), renders
│                        <LibraryItemClient> (AI panel / offline-access feature
│                        flags from env)
└── ql/[slug]/page.tsx   PUBLIC QuickLink view — no auth (middleware PUBLIC_PATHS
                         includes /library/ql). Random-UUID token, published-only,
                         infected-file block, IP rate-limit, 60s presigned URLs,
                         access logged to library_log.
```

UI lives in `components/library/` (`LibraryApp`, `LibraryItemClient`, …).
Client API: `lib/api/library.ts`.

## Backend

- Services `server/services/library.service.ts`, `library-ask.service.ts`;
  repositories `library.repository.ts`, `library-chunk.repository.ts`.
- Prisma models: `library`, `library_attachment`, `library_chunk`,
  `library_favorite`, `library_file_version`, `library_log`,
  `library_progress`, `library_upload_session`.
- API under `/api/library/**`: list/`[id]`, `attachments`, `upload`, `suggest`,
  `link-metadata`, and `ql` (public QuickLink).

## Conventions

- i18n: server pages use `getTranslations`; namespaces live with the
  `components/library/*` UI (document i18n there).
- Public `ql/[slug]` is security-sensitive: keep the published+not-deleted +
  scan-status + rate-limit + short-lived-URL invariants intact (see the file's
  header comment) for any change.
- `[id]/page.tsx` passes a raw server DTO with `as any`; the client re-fetches via
  TanStack Query for edits.
