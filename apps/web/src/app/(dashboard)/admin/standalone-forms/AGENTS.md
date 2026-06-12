# Standalone-forms module (`/admin/standalone-forms`)

Admin surface for **standalone form intake** — exposing a published Ga10 form definition as a self-contained form that can be embedded around the app or filled by anonymous/tokenized recipients. Per standalone: bind a published form, manage **placements** (where it renders) and **single-use access tokens** (emailed links). Submissions can fan out an alert to a target role (`alertTargetRole`).

## Structure

```
standalone-forms/
├── page.tsx                      # RSC shell: breadcrumb/title (adminPages.standaloneForms.*) +
│                                 #   subtitle from integrations.standaloneForms + <StandaloneFormsClient/>
└── standalone-forms-client.tsx   # 'use client' — owns EVERYTHING:
                                  #   left: "new from existing" (pick published form + anon/portal flags) +
                                  #     optional "new from description" (AI, gated on capability) + standalone list
                                  #   right: selected detail — placements (add: kind+target) + access tokens (issue).
```

**No AppDialog / modal.** Two-column `grid 340px 1fr`; selection + create are in-component state. Fixed bottom-right `notice` toast. Plain `useState`, no RHF.

## Backend

- Routes (`src/app/api/admin/standalone-forms/`):
  - `GET` / `POST /api/admin/standalone-forms` — list (`standalones` + publishable `forms`) / create from an existing `formDefinitionId`.
  - `POST /api/admin/standalone-forms/from-description` — **AI** create a brand-new form from NL (gated by capability `ai.form-builder-nl`, resolved via `GET /api/ai/capabilities`).
  - `GET` / `POST /api/admin/standalone-forms/[id]` — detail / add placement (`{ kind, target }`).
  - `POST /api/admin/standalone-forms/[id]/token` — issue a single-use access token (`{ recipient? }` → `{ url, expiresAt }`).
- Service: `src/server/services/standalone-forms.service.ts`. Zod: `src/server/http/schemas/standalone-forms.ts`. AI prompts: `src/server/ai/prompts/standalone-form-from-description.ts`, `standalone-routing.ts`.
- Prisma: `form_standalone`, `form_placement`, `form_access_token`, over `form_definition` (+ `form_definition_version`).
- Placement kinds (client enum): `inline`, `modal-button`, `sidebar-panel`, `widget`, `dedicated-page`.
- **Async alert fan-out is a separate feature, not this module:** `src/server/queues/standalone-alert.queue.ts` + the worker job `apps/worker/src/jobs/standalone-alert.job.ts` (emits the WebSocket `alert:new`). Leave those intact.

## Conventions

- **i18n:** dual namespace — `useTranslations('adminPages')` (`standaloneForms.*`) **and** `useTranslations('integrations.standaloneForms')` (form-builder labels: `newFromExisting`/`selectForm`/`createStandalone`/`generateWithAi`/etc.). Mutations send CSRF (`ga10_csrf`).
