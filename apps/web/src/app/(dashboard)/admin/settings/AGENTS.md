# Admin settings module (`/admin/settings`)

A small grab-bag of admin settings sub-pages. Currently **only the AI sub-page is real**; the theme sub-page is a redirect stub.

## Structure

```
settings/
├── ai/
│   ├── page.tsx               # RSC shell (force-dynamic): breadcrumb/title + <AiSettingsClient/>
│   └── ai-settings-client.tsx # 'use client' — AI capability toggles + monthly spend/budget card
└── theme/
    └── page.tsx               # STUB: server redirect('/admin/system-settings/appearance'). No UI here.
```

There is no `settings/page.tsx` index — only the two sub-routes above.

## AI sub-page (`/admin/settings/ai`)

- Shows a **monthly AI budget** card (spend / limit / pct bar, calls + tokens) and the **AI capabilities** grouped by tier (1/2/3), each a toggle with a per-office override + Reset.
- Routes consumed:
  - `GET /api/admin/ai-settings?officeId=` / `PUT` (toggle) / `DELETE` (reset override) — `{ capKey, enabled, officeId }`.
  - `GET /api/admin/ai-budget?officeId=` — spend snapshot.
  - `GET /api/admin/ai-settings/events` — **SSE** (`EventSource`); on `ai_settings_updated` the client re-fetches so any admin's toggle reflects within ~1s.
- Backend: `src/server/services/office-ai.service.ts` + `src/server/repositories/office-ai-settings.repository.ts` (Prisma `office_ai_settings`); budget via `src/server/services/ai-budget.service.ts`. Zod: `src/server/http/schemas/ai-settings.ts`. SSE bus over Redis. The client currently views global only (`officeId` is fixed `null`).

**No AppDialog / modal.** Toggles + a fixed-position error line; plain `useState`. CSRF token (`ga10_csrf`) sent on PUT/DELETE.

## Conventions

- **i18n:** `useTranslations('adminPages')`, keys under `settings.ai.*` (`tiers.{1,2,3}`/`columns.*`/budget strings/errors).
- **Note:** the primary AI settings surface referenced elsewhere is `/admin/ai-settings`; this `settings/ai` page is a thin admin view over the same `office_ai_settings` data. The user-facing theme picker now lives at `/admin/system-settings/appearance` (this `theme/page.tsx` only redirects there).
