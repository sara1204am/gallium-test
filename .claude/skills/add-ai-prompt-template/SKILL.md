---
name: add-ai-prompt-template
description: "Use when adding a new versioned AI prompt template (Anthropic Claude or OpenAI) wired through Langfuse. Complements `add-ai-capability` (workflow entry point) and `build-agent-task` (multi-step agent loops). Triggers on 'new prompt template for X', 'add an AI feature for Y', 'create a Langfuse prompt', 'wire a Zod-typed LLM call'. Specific to Gallium: prompt text lives in Langfuse (not in code), `@langfuse` v3 SDK with `getPrompt(name, { version, label: 'production' })`, `langfuse.generation` for tracing, PII goes to `metadata` only — never `input`/`output`."
---

# Add AI Prompt Template

## When to Use

- Adding a new LLM call (one-shot: suggest, validate, chat; not a multi-step agent — see `build-agent-task`).
- New capability under the Global AI Assistant or any Ga10Forms / beneficiary / report AI feature.
- New prompt version that must be promotable in Langfuse without a redeploy.
- Skip this skill when the call is a server-only retrieval (use `add-api-endpoint`) or when the call is purely an embedding lookup (no prompt text involved).

## Inputs

- Capability slug (e.g. `beneficiaries.suggestion`, `forms.validate`).
- Model: default `claude-sonnet-4-5`; switch to `claude-opus-4-1` only when the call is long-context reasoning or complex planning.
- Input fields (free text + structured fields — list each).
- Output shape (Zod schema; use `z.object` with strict mode).
- Whether the call uses JSON-mode / tool-use / plain text.
- Temperature + max_tokens defaults.

## Output

- Types in `packages/shared/src/types/llm/<slug>.ts` (`<Slug>Input`, `<Slug>Output`).
- Zod schemas in `packages/shared/src/schemas/llm/<slug>.ts`.
- Langfuse prompt created (manual step) and versioned — production label required.
- Call site `apps/web/src/server/llm/<slug>.ts` exporting `run<Slug>(input): Promise<<Slug>Output>`.
- Unit test at `apps/web/src/server/llm/__tests__/<slug>.test.ts`.
- Wired into a feature (consumer Route Handler or Server Action).
- New i18n namespace `ai.<slug>` for any user-visible strings.

## Workflow

1. **Types** — `packages/shared/src/types/llm/<slug>.ts`:
   ```ts
   import { z } from 'zod';
   export interface <Slug>Input { locale: string; /* ... */ }
   export interface <Slug>Output { /* typed per Zod */ }
   ```
2. **Zod** — `packages/shared/src/schemas/llm/<slug>.ts`:
   ```ts
   export const <slug>InputSchema = z.object({ locale: z.string().length(2), /* ... */ });
   export const <slug>OutputSchema = z.object({ /* strict: pass z.strictObject(...) */ });
   export type Parsed<Slug>Output = z.infer<typeof <slug>OutputSchema>;
   ```
3. **Langfuse prompt** — in the Langfuse UI, create a prompt named `<slug>` with placeholders `{{beneficiary_name}}`, `{{locale}}`, etc. (Chat-style for Claude, chat messages for OpenAI). Set the `production` label on the version you want callers to see.
4. **Call site** — `apps/web/src/server/llm/<slug>.ts`:
   ```ts
   import { Langfuse } from '@langfuse/langfuse';
   import { traced } from '@ga10/observability';
   import Anthropic from '@anthropic-ai/sdk';
   import { <slug>InputSchema, <slug>OutputSchema } from '@ga10/shared/schemas/llm/<slug>';

   const langfuse = new Langfuse();
   const anthropic = new Anthropic();

   export async function run<Slug>(input: <Slug>Input): Promise<Parsed<Slug>Output> {
     const parsed = <slug>InputSchema.parse(input);
     const prompt = await langfuse.getPrompt('<slug>', { version: 1, label: 'production' });
     const compiled = prompt.compile({ locale: parsed.locale /* ... */ });
     return traced('llm.<slug>', async (span) => {
       const msg = await anthropic.messages.create({
         model: 'claude-sonnet-4-5',
         max_tokens: 1024,
         temperature: 0.2,
         system: compiled,
         messages: [{ role: 'user', content: /* user prompt */ }],
       });
       const text = msg.content[0]?.type === 'text' ? msg.content[0].text : '';
       langfuse.generation({
         name: '<slug>',
         model: 'claude-sonnet-4-5',
         input: compiled,
         output: text,
         usage: { input: msg.usage.input_tokens, output: msg.usage.output_tokens, total: msg.usage.input_tokens + msg.usage.output_tokens },
         metadata: { locale: parsed.locale, /* request id, NOT beneficiary PII */ },
       });
       const json = JSON.parse(text);
       return <slug>OutputSchema.parse(json);
     });
   }
   ```
5. **Test** — `vi.mock('@anthropic-ai/sdk')` and `vi.mock('@langfuse/langfuse')`; assert the call passes the compiled prompt and the output is Zod-validated. Include one fixture where the model returns malformed JSON to assert the parse failure path.
6. **Wire** — call `run<Slug>` from the feature's Route Handler / Server Action; pass user id only, never raw beneficiary fields, into `metadata`.

## Project Conventions

- **Prompt text lives in Langfuse**, never in code. Pin a `version` for reproducibility; pin `label: 'production'` for current callers.
- **PII policy** — raw beneficiary data (names, DNI, phones) MUST go in `metadata` with `pii: true` flag, NEVER in `input` / `output`. The PII redaction layer (`apps/web/src/server/observability/redact.ts`) scrubs those fields from traces automatically.
- **JSON-mode contract** — every output must round-trip through Zod. If the model returns prose, do not call `JSON.parse` on it — prompt it to output JSON and parse with `safeParse`.
- **Model default** — `claude-sonnet-4-5` (Anthropic SDK). Use `claude-opus-4-1` only when the task is genuinely hard (multi-doc synthesis, planning) — explain why in the ADR.
- **Tracing** — wrap the call in `traced('llm.<slug>', fn)`. Always pass `usage` to `langfuse.generation` for cost dashboards.
- **Do not import from `apps/web/src/lib/*`** in the call site; `server/` is server-only.
- **Langfuse SDK init** — pull API keys from `env` via `@ga10/config`; do not hardcode.

## Reference

- Langfuse docs: https://langfuse.com/docs/prompts (getPrompt + compile).
- Anthropic SDK: https://docs.anthropic.com/en/api/messages (messages.create, JSON-mode via tool-use).
- Existing call site: `apps/web/src/server/llm/beneficiaries.suggestion.ts` (canonical example).
- Tracing helper: `apps/web/src/server/observability/traced.ts`.
- PII redaction: `apps/web/src/server/observability/redact.ts`.
- ADR: `docs/adr/0023-llm-prompt-versioning.md`.
