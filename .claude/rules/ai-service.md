---
paths:
  - "apps/web/src/lib/ai/**/*.ts"
  - "apps/web/src/server/ai/**/*.ts"
  - "apps/web/src/app/api/ai/**/*.ts"
---

# AI Service Layer Rules

- Server-side AI calls go through `src/server/ai/` (LLM proxy). Never expose `OPENAI_API_KEY` to the client.
- Client-side hooks: `useAIAutoSuggest` (field auto-complete), `useAICapability(key)` (generic bridge for all other capabilities), `useAIAgent` (tool-use agent). There are no per-use-case hooks like `useAIFormAssistant`.
- All hooks first query `LocalSuggestionEngine` (Dexie). Only fall back to LLM if local has <3 results.
- Streaming responses: use Server-Sent Events from `app/api/ai/chat/route.ts` (`Response` with `text/event-stream`).
- Heavy/agent tasks (`/api/ai/agent`) enqueue a BullMQ job in the worker; result via raw `ws`.

## LocalSuggestionEngine Tables (Dexie)

```typescript
field_frequency:        { id, field, value, context, count, lastSeen }
field_correlation:      { id, fieldA, valueA, fieldB, valueB, count }
user_behavior_pattern:  { id, userId, pattern, frequency, lastSeen }
```

## Suggestion Strategy

```
1. User types ≥2 chars in field
2. Hook queries LocalSuggestionEngine (returns in <10ms)
3. If ≥3 local results, return them (no LLM)
4. Else, query LLM via /api/ai/suggest (500-2000ms)
5. User selection → record in Dexie (learning)
```

## Prompt Building

- All prompts have a system role explaining the form context.
- Include: form code, current values, language, role.
- Maximum 4k tokens per prompt. Use a context selector if more.
- Never include PII (passwords, tokens). Strip in prompt builder.

## NEVER

- Never call OpenAI from the client.
- Never persist LLM raw responses; persist only the final user-selected suggestion.
- Never ship a chatbot UI without rate limiting.
