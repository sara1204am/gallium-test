---
description: Add a new AI-powered capability (suggest, validate, chat, agent task).
---

# Add AI Capability

## Inputs

- Capability type: `auto-suggest` | `form-assistant` | `data-validation` | `chat` | `agent` | `pattern-detection`.
- Trigger: field blur, button click, voice command.
- Local-first feasible? (yes if pattern is simple lookup; no if reasoning required).

## Steps

1. **Local-first**: extend `LocalSuggestionEngine` table if pattern can be derived from history.
2. **LLM endpoint**: `app/api/ai/<capability>/route.ts` from `_templates/route-handler.template.ts`.
   - Validate input with Zod.
   - Call `LLMService` (OpenAI/Anthropic via `src/server/ai/llm.ts`).
   - Strip PII before sending.
   - Stream response if long (SSE).
3. **Heavy / agent jobs**: enqueue BullMQ instead of inline. Skill `add-background-job`.
4. **Hook**: most capabilities go through the generic bridge `useAICapability(key)` (`apps/web/src/hooks/useAICapability.ts`), which first queries local, then falls back to the API. Specialized hooks: `useAIAutoSuggest` (field auto-complete) and `useAIAgent` (tool-use agent).
5. **Wire into UI**: form field, page, or chatbot widget.
6. **Tests**: mock the LLM client with deterministic fixtures. E2E uses a test mode that returns canned responses.
7. **Rate limit**: `consumeRateLimit(redis, { name: '<capability>', points: 30, duration: 60 }, key)` per user (`apps/web/src/server/http/rate-limit.ts`).
8. **Logging**: log token usage per call (cost monitoring).

## Capability menu (when to pick which)

| Capability | When | Hook | Surface |
|---|---|---|---|
| Auto-suggest | Repeated entries in text / select fields | `useAIAutoSuggest` | Inside a `Ga10FormsRenderer` field |
| Validate / assist / summarize / classify / detect | Per-field or per-form assist, import rules, analytics, chat | `useAICapability('<key>')` (generic bridge) | Side panel, validation step, or widget |
| Agent (tool use) | Tasks that span multiple actions | `useAIAgent` (Tier 3) | Command Palette / agent UI |

> There is **no** dedicated `useAIFormAssistant` / `useAIDataValidation` / `useAIPatternDetection` / `useAIChat` hook — declare a capability key and consume it via the generic `useAICapability(key)` bridge.

## Rules

- `ai-service.md`
- `server-layer.md`
- `security.md`
- `testing.md`

## Validation

- Hook returns a result in <200ms when local has data.
- LLM fallback works under realistic latency.
- No `OPENAI_API_KEY` reachable from the client bundle.
