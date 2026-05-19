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
4. **Hook**: `apps/web/src/hooks/useAI<Capability>.ts`. First queries local, falls back to API.
5. **Wire into UI**: form field, page, or chatbot widget.
6. **Tests**: mock the LLM client with deterministic fixtures. E2E uses a test mode that returns canned responses.
7. **Rate limit**: `withRateLimit({ points: 30, duration: 60 })` per user.
8. **Logging**: log token usage per call (cost monitoring).

## Capability menu (when to pick which)

| Capability | When | Hook | Surface |
|---|---|---|---|
| Auto-suggest | Repeated entries in text / select fields | `useAIAutoSuggest` | Inside a Ga10Forms field |
| Form assistant (chatbot) | Multi-step or wizard-like forms | `useAIFormAssistant` | Side panel next to the form |
| Smart validation | Data import or complex business rules | `useAIDataValidation` | Validation step in import flow |
| Pattern detection | Historical analytics, admin views | `useAIPatternDetection` | Dashboard widget |
| Chat (general) | Open-ended Q&A | `useAIChat` | Chatbot widget |
| Agent (tool use) | Tasks that span multiple actions | `useAIAgent` (Tier 3) | Command Palette / agent UI |

## Rules

- `ai-service.md`
- `server-layer.md`
- `security.md`
- `testing.md`

## Validation

- Hook returns a result in <200ms when local has data.
- LLM fallback works under realistic latency.
- No `OPENAI_API_KEY` reachable from the client bundle.
