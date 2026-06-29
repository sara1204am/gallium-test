# AGENTS.md — `components/ai/styling`

Renders the **`style` action card** for the Global AI Assistant. The card is
returned by the `ai.agent` worker when the LLM calls the `style_suggest` tool
(defined in `@ga10/shared`); the widget renders it here and the user must
click Apply (or Edit in Admin) for any change to be persisted.

## Architecture

- **`StylingCard.tsx`** — `'use client'`. Renders a preview (swatches for theme,
  logo mockup for branding, mini login/portal mockup for layout scopes) plus
  an **Apply** button and a deep-link to the relevant Admin tab. Apply persists
  via `putSection` (`@/lib/api/system-settings`) — the superadmin-gated
  system-settings save — then invalidates the `['system-settings']` query.
  Reads current settings via `fetchAllSettings()`; uses `contrastRatio`
  (`@/lib/color-contrast`) for the theme contrast warning. `SCOPE_TO_ADMIN_TAB`
  maps each scope to its admin domain route: `theme`/`branding` →
  `/admin/system-settings/appearance`, `login`/`portal` →
  `/admin/system-settings/access`.
- **`payload.ts`** — pure mapping from an LLM-proposed `AgentStyleCard` to the
  section update payload. `buildPayload(scope, card, current)` branches on
  `scope` (`theme` | `branding` | `login`; portal handled inline) and fills any
  omitted fields from the current settings so partial updates work. Imports only
  `AgentStyleCard` from `@ga10/shared` (no Zod schema here). **This is the only
  place the AI suggestion meets the server payload** — keeping it pure lets us
  unit-test the full transformation without a DOM.
- **`StylingCard.test.tsx`** + **`payload.test.ts`** — 14 tests covering
  preview rendering, all 4 scopes (theme, branding, login, portal), fallback
  to current settings when the LLM omits fields, invalid hex rejection, and
  invalid enum rejection.

## HITL rule

The card is the **only** path that calls the persistence API. The LLM
returns a card; the user clicks Apply; only then is anything written to the
DB. Card preview is rendered client-side so the user can decide without
rounding through the LLM again.

## Adding a new scope

1. Add the new value to `AgentStyleScope` and the `AgentStyleCard` fields in
   `packages/shared/src/types/agent-cards.ts`.
2. Extend `cardForToolCall` to map `style_suggest` args → card fields.
3. Add a `Preview` component in `StylingCard.tsx` and a case in the
   `preview` switch.
4. Add a `buildPayload` branch in `payload.ts` (mirror the existing
   `theme` / `branding` / `login` branches; shape it to the matching
   `putSection` domain payload).
5. Map the new scope to its admin domain route in `SCOPE_TO_ADMIN_TAB`.
6. Add `cards.style.scopeX` to all 7 message files.
7. Extend `payload.test.ts` + `StylingCard.test.tsx`.

## Critical files

- `StylingCard.tsx` — the renderer.
- `payload.ts` — the pure transform (test without DOM).
- `StylingCard.test.tsx` + `payload.test.ts` — coverage.
- `../../../lib/color-contrast.ts` — WCAG 2.2 helper (shown as a non-blocking
  warning on the theme preview when `primary`/`primaryFg` contrast < 3:1).
- `.claude/skills/ai-styling-assistant/SKILL.md` — full discoverability +
  tool-call shape + scope map.

## Read first

- `.claude/skills/ai-styling-assistant/SKILL.md` (canonical reference for
  this feature).
- `.claude/skills/rebrand-platform/SKILL.md` (the code-level sibling).
- The parent `apps/web/src/components/ai/assistant/AGENTS.md` (HITL rule,
  card architecture, engine seam).
