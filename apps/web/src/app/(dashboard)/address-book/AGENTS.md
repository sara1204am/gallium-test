# Address Book module

Staff-facing CRM-lite: contacts directory with table/card views, a rich 5-tab
contact detail page, comms log, relationships graph, and import/export/quality
tooling.

## Layout

```
address-book/
├── page.tsx                  Thin server shell → <AddressBookClient>
├── address-book-client.tsx   List (PrimeReact DataTable + card grid), quick
│                             filters, bulk delete, ExportMenu, saved searches,
│                             contact form modal (AppDialog)
├── layout.tsx                Renders {children} + {modal} parallel slot
├── new/ · [id]/edit/         Full-page form fallbacks
├── @modal/(.)new/            Intercepting modal for create
├── [id]/
│   ├── page.tsx              Detail — Overview / Comms / Relationships /
│   │                         Compose / Duplicates tabs (D3 force graph,
│   │                         completeness ring, QR AppDialog)
│   ├── layout.tsx · @modal/(.)edit/   intercepting edit modal
│   └── edit/page.tsx
├── import/page.tsx           Redirect → /admin/import?entityType=address_book
└── quality/page.tsx          Data-quality / duplicate-merge tooling
```

Shared leaves in `components/address-book/` (`ContactForm`, `ContactFormModal`).
Client API in `lib/api/address-book.ts`; completeness in `lib/contact-completeness.ts`.

## Backend

- Service `server/services/address-book.service.ts`, repository
  `server/repositories/address-book.repository.ts`.
- Prisma model: `contact` (plus contact tags/relationships/comms-log columns).
- API under `/api/address-book/**`: list/create, `[id]` CRUD, `[id]/comms`,
  `[id]/relationships`, `[id]/duplicates`, `[id]/enrich`, `[id]/qrcode`,
  `[id]/vcard`, `[id]/send-email`, `[id]/send-sms`, `[id]/hard-delete`,
  plus `export`, `import/**`, `merge`, `quality`, `saved-searches/**`, `tags`.

## Conventions

- Modals use `AppDialog` from `@/components/ui/AppDialog` (contact form, QR,
  log-activity, vincular-contacto), plus intercepting `@modal` routes.
- i18n: `useTranslations('dashboardPages')`, key prefix `addressBook.*`.
- This module pre-dates the `.g-*` redesign: it uses PrimeReact + inline styles
  and hardcoded Spanish strings in the detail tabs (comms/relationships/compose);
  the list page is fully translated. Treat the inline-style / es-ES strings as
  legacy debt, not the pattern for new code.
