---
name: ai-styling-assistant
description: Use when the user asks the Global AI Assistant to change colors, branding, the staff theme, the login screen, or the beneficiary portal look. Triggers on intents like "cambia los colores", "rebrand", "primary a #FF6B35", "hazlo oscuro", "cambia el logo", "make it look like Apple", "change the portal to a teal gradient". Do NOT use for code-level preset changes (use rebrand-platform) or admin UI clicks (route the user to /admin/system-settings/themes).
---

# AI Styling Assistant

A NL → preview-card flow for visual styling changes. Powered by the existing
Global AI Assistant (`apps/web/src/components/ai/assistant/`) and the existing
`ai.agent` BullMQ worker. **No new routes, no new queues, no new services.**

## Architecture (one paragraph)

The `ai.agent` worker exposes a `style_suggest` tool to the LLM. The LLM emits
a structured tool-call with one of four scopes (`theme | branding | login | portal`).
The worker maps the tool-call to a new `AgentStyleCard` (type `'style'`).
The widget renders the card with a preview + Apply + Edit-in-Admin.
**The Apply button is the only path that calls the existing admin PUT endpoint
(`/api/admin/system-settings/{themes,branding,login,portal}`) — the LLM never
persists anything.**

## When the LLM should call `style_suggest`

Call it when the user's request is about visual styling and they want a
preview before persisting. Specifically:

- "Change the staff primary to #ff6b35 / a vibrant orange / our brand color"
- "Switch to dark mode" / "hazlo oscuro" / "light mode por favor"
- "Use a teal-to-sky gradient for the portal" / "cambia el portal"
- "Rename the platform to Acme" / "el nombre debería ser…"
- "Use the gradient logo preset" / "cambia el logo"
- "Make the login screen solid blue" / "cambia la pantalla de login"

Do NOT call it for: navigation, record lookups, help questions, pre-filling forms
(use the existing `navigate` / `search_records` / `prefill_*` tools).

## When the LLM should NOT call it (clarify / reject)

- Scope ambiguous and no reasonable default → ask via plain text (the agent
  will surface the question in its reply). Example: "change the color" with no
  scope → reply "Do you mean the staff theme, branding, login, or portal?".
- The request isn't about styling → ignore and answer normally.
- The user wants a *named* preset (e.g. "ship the Ocean preset to everyone")
  → this is a code change, route to `rebrand-platform` Path B.

## Tool call shape (the only fields the LLM should emit)

```json
{
  "scope": "theme" | "branding" | "login" | "portal",
  "summary": "<one-sentence human explanation>",
  // theme only
  "mode": "light" | "dark",
  "tokens": { "primary": "#ff6b35", "primaryFg": "#ffffff", "bg": "#0a0a0a",
              "fg": "#fafafa", "border": "#262626", "muted": "#737373",
              "danger": "#ef4444", "radius": "0.5rem" },
  // login only
  "layout": "split-left" | "split-right" | "fullbg-modal" | "solid-color-modal",
  "solidColor": "#2563eb",
  // portal only
  "layout": "split-card" | "centered-card",
  "gradientFrom": "#10b981",
  "gradientTo": "#0ea5e9",
  "showSignup": true,
  // shared (login + portal)
  "overlayText": "Welcome back",
  // branding only
  "platformName": "Acme",
  "presetId": "filled" | "outline" | "gradient" | "mono" | "rounded" | "sharp"
}
```

All hex values must be 6-digit (`#rrggbb`). Radius must be a CSS length
(`0.5rem`, `8px`, …). Server validation re-checks every value; malformed
proposals are dropped at the worker before they ever become a card.

## Card → endpoint mapping (the only path the user can apply)

| Card scope | Admin endpoint | Deep link to Admin |
| --- | --- | --- |
| `theme` | `PUT /api/admin/system-settings/themes` | `/admin/system-settings/themes` |
| `branding` | `PUT /api/admin/system-settings/branding` | `/admin/system-settings/branding` |
| `login` | `PUT /api/admin/system-settings/login` | `/admin/system-settings/login` |
| `portal` | `PUT /api/admin/system-settings/portal` | `/admin/system-settings/portal` |

All four require `super_admin` (Casbin `system_settings:*`). The card's Apply
button issues the PUT with the same payload the admin UI uses — the server is
the single source of truth for validation. The client fetches the current
settings to fill in any fields the LLM omitted (so partial updates work).

## HITL rule (non-negotiable)

The LLM MUST NOT persist anything itself. It MUST return a card. The user MUST
click Apply or Edit-in-Admin. The card's preview is rendered client-side
(swatches / mini login mockup / mini portal mockup) so the user can decide
without an extra round-trip.

## What this skill does NOT cover (link to rebrand-platform)

- Adding a new named theme preset baked into the product (use
  `rebrand-platform` Path B).
- Changing the default brand shipped in source (use `rebrand-platform` Path C).
- Multi-tenant per-domain themes (not supported at all).
- Custom font injection (the LLM should not propose `fontFamily`; the
  admin editor doesn't expose it).
- Shadows, semantic tokens, and per-component tokens (out of scope; the
  platform doesn't runtime-edit them).

## Critical files

- `packages/shared/src/types/agent-tools.ts` — `style_suggest` tool definition.
- `packages/shared/src/types/agent-cards.ts` — `AgentStyleCard` + `cardForToolCall` mapping.
- `apps/web/src/components/ai/styling/StylingCard.tsx` — the card renderer (preview + Apply + deep-link).
- `apps/web/src/components/ai/assistant/MessageList.tsx` — dispatch to `StylingCard` for `type: 'style'`.
- `apps/web/messages/{en,es,…}.json` — `aiAssistant.cards.style.*` namespace.
- `apps/web/src/lib/color-contrast.ts` — WCAG helper (warning when < 3:1).

## Read first

- `.claude/skills/rebrand-platform/SKILL.md` (the "no-code" admin path that
  this skill complements).
- `.claude/skills/add-ai-capability/SKILL.md` (the pattern this skill follows,
  even though it doesn't add a new route).
- The parent `apps/web/src/components/ai/assistant/AGENTS.md` (HITL rule and
  card architecture).
