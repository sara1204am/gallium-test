# AGENTS.md — Global AI Assistant (`components/ai/assistant`)

A floating, role-aware conversational assistant mounted app-wide in the authenticated
dashboard shell. It lets users navigate, look up records, ask how-to questions, and (for
write roles) prefill new-beneficiary / new-alert forms — all from a chat panel. The widget
renders into `document.body` via `createPortal`, so it overlays every dashboard route.

Mounted once by `AppShell/index.tsx`: `<AssistantWidget />` (the panel + FABs) and
`<AssistantFabToggle />` (the topbar star button that shows/hides the launcher). All styles
live in `apps/web/src/styles/ai-assistant.css` (`.ai-*` classes), imported via `globals.css`.

## Architecture

- **`AssistantWidget`** — KEYSTONE orchestrator (`'use client'`). Resolves the user role +
  first name (`me()`), gates visibility on the `ai.agent` capability (re-fetches
  `/api/ai/capabilities` itself because the shared provider goes stale after client login),
  loads/saves server settings via TanStack Query, owns the settings-modal open state, and
  wires the `⌘J` / `Esc` keyboard shortcuts. Portals `AssistantFabs` + `AssistantPanel` +
  `AssistantSettingsModal` into `document.body`.
- **`store.ts`** — Zustand store for the shared UI shell: `open` / `expanded` / `closing` /
  `fabsVisible`. Shared so the topbar toggle, `⌘J`, the FAB, and deep-links all drive one
  panel. `fabsVisible` is persisted in `localStorage` (`ga10-assistant-fabs`).
- **`useAssistant.ts`** — owns all *conversation* state (messages, input, mic, cost, error,
  history selection) and behaviour: send, token-stream animation, retry, vote, card
  confirmation (`router.push`), new/select conversation. Settings come in from the widget.
- **Engine seam (`AssistantEngine` in `types.ts`)** — `respond()` adapter. Two impls:
  - **`useBackendEngine.ts`** (production) — POSTs to `/api/ai/agent` and resolves on the
    `agent:done` WebSocket event (`agent:failed` / 45s timeout → reject). Carries
    `{ result, cards, citations }`. This is what the widget actually uses.
  - **`engine.ts`** (`simulatedEngine`) — keyword-heuristic stand-in returning demo cards +
    canned history transcripts. Same seam; used in tests / as fallback reference.

## HITL & role behaviour

- **Human-in-the-loop:** the assistant NEVER persists writes. Prefill cards (`open-form`)
  only `router.push` to the real `/beneficiaries/new` or `/admin/alerts/new` route with
  query params; the user reviews and saves in the actual form. Report cards just confirm.
- **Branching by role:** write roles = `superadmin | admin | editor` (`isWriteRole`).
  `EmptyState` shows write / read / portal (`beneficiary`) suggestion sets; the engine and
  `AssistantSettingsModal` lock the `prefillBeneficiary` / `prefillAlert` features behind
  `beneficiary:* write` / `alert:* write` for non-write roles.
- **Card types** (`ActionCard.tsx` + `../styling/StylingCard.tsx`): `navigate`, `record`, `report`, `open-form`
  (beneficiary | alert), and `style` (visual styling preview — see ai-styling-assistant skill).
  Types are SHARED with the backend agent via `@ga10/shared` (`AgentCard` union).

## API endpoints

- `POST /api/ai/agent` — submit a message (returns `{ cached, result }` or a `jobId`).
- `agent:done` / `agent:failed` WebSocket events — async agent result.
- `GET /api/ai/capabilities` — `ai.agent` enabled/visibility gate for the launcher.
- `GET/PUT /api/ai/settings` — user AI settings (BYO key write-only, never returned).

## Modal pattern

`AssistantSettingsModal` uses the canonical **`AppDialog`** (`@/components/ui/AppDialog`) —
provider/features/privacy sections via React Hook Form + Zod, with a dirty-guard discard
prompt. The conversation `AssistantPanel` is NOT a dialog component: it is a portaled
`<section role="dialog">` with its own scrim + slide animation (not `AppDialog`).

## i18n

- Namespace **`aiAssistant.*`** — every component calls `useTranslations('aiAssistant')`.
- Demo copy inside `engine.ts` is intentionally English/untranslated (it stands in for model
  output, not app chrome). All actual UI strings go through next-intl.
- The `style` card adds `aiAssistant.cards.style.*` (10 keys: kicker, title, apply, applying,
  applied, applyError, editInAdmin, scopeTheme/Branding/Login/Portal). These must exist in
  all 7 language files (`messages/{en,es,ca?,gl?,fr,it,de,pt,ar}.json`); new languages ship
  with `[TODO]` placeholders.

## Critical files

- `AssistantWidget.tsx` — orchestrator, capability gate, settings, keyboard shortcuts.
- `store.ts` — Zustand open/expanded/fabs shell state.
- `useAssistant.ts` — conversation state + handlers.
- `useBackendEngine.ts` — real engine (`/api/ai/agent` + WS).
- `engine.ts` — simulated engine + canned transcripts.
- `types.ts` — `AssistantEngine` seam, settings, card/citation re-exports from `@ga10/shared`.
- `AssistantPanel.tsx` + `PanelHeader.tsx` / `MessageList.tsx` / `InputBar.tsx` — panel shell.
- `AssistantFabs.tsx` + `AssistantFabToggle.tsx` — launcher FAB + topbar toggle.
- `AssistantSettingsModal.tsx` — `AppDialog` settings form.
- `ActionCard.tsx` + `EmptyState.tsx` + `../styling/StylingCard.tsx` — card renderers + role-based suggestions.

## Read first

- `.claude/rules/react-patterns.md`
- `.claude/rules/i18n.md`
- The parent `apps/web/src/components/AGENTS.md` (AppDialog + ToastContext conventions).
