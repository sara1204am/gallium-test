# Marketplace module (`/admin/marketplace`)

Internal **form marketplace**: publish a `form_definition` as a reusable listing (with
AI-generated quality signals), browse/search listings, assign them to scopes with version
pinning, and import a `.ga10form` file. Single-screen, state-driven master/detail (list +
selected-listing panel) — no route navigation, no AppDialog modal.

## Structure

```
marketplace/
├── page.tsx              # RSC shell (fullWidthPage, breadcrumb/title/subtitle) + <MarketplaceClient/>
└── marketplace-client.tsx# 'use client' — owns everything: search (q/tag), listing list, selected
                          #   ListingDetail panel, and the publish / assign / import forms (inline,
                          #   not modals). All styling inline.
```

## Conventions

- **i18n:** `useTranslations('adminPages')` → `marketplace.*` (`metaTitle`/`title`/`subtitle`/
  `publish`/`publishWithAi`/`notices.*`/...).
- **Data:** plain `fetch` (`credentials:'include'`, CSRF from `ga10_csrf` cookie via local
  `getCsrf()`). Endpoints:
  - `GET /api/admin/marketplace?q&tag` — list (`{ listings }`)
  - `GET /api/admin/marketplace/[id]` — detail (assignments, duplicateOf, upgradeAvailable)
  - `POST /api/admin/marketplace` — publish (`{ formDefinitionId, title? }`, runs AI signals)
  - `POST /api/admin/marketplace/[id]/assign` — `{ scopeKind: office|role|portal|global, scopeValue }`
  - `GET /api/admin/marketplace/[id]/export` — download the listing as a `.ga10form` (browser nav, not fetch)
  - `POST /api/admin/marketplace/import` — import a `.ga10form`
- **Server:** `marketplace.service.ts` (`listMarketplace`/`getListing`/`publishListing`/
  `assignListing`/`importListing`) → gates on Casbin **`form:*`** (read/write), not a
  `marketplace:*` resource. AI publish signals (quality score, gaps, duplicate detection) via `server/ai`.
- **DB:** `form_marketplace` (listing: status, publishedVersion, aiQualityScore, aiGapsJson,
  aiDuplicateOf) + `form_assignment` (scope-pinned), referencing `form` definitions
  (`apps/web/prisma/schema.prisma`).

## Notes

- Detail surfaces `upgradeAvailable` (pinned version behind the published one) and `_count.assignments`.
- Assignments with `scopeKind === 'global'` carry a null `scopeValue`; all others require one.
