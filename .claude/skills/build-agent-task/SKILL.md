---
name: build-agent-task
description: Build a new multi-step LLM agent task (Anthropic tool use loop with `@anthropic-ai/sdk@0.96`) that calls typed Zod tools and terminates on `stop_reason: end_turn`. Project-specific because it knows the agent runtime location (`apps/web/src/server/agents/`), the Langfuse prompt-versioning convention, the PII-redaction rules (raw beneficiary data must not reach the model unless the tool is `getBeneficiary`), and the model-routing default (`claude-sonnet-4-5` for simple, `claude-opus-4-1` for complex). Complements `add-ai-capability` (one-shot suggest/validate/chat). Use when an agent task needs more than one tool call to complete.
---

# Build Agent Task

Build a multi-step agent task — a Claude loop that picks tools, gets results, repeats, and returns a final answer. Distinct from `add-ai-capability` (which is one-shot).

## When to Use

- The user wants the model to chain 2+ tools before producing a result (e.g. "look up the beneficiary, then summarize their last 3 notes, then draft a follow-up").
- A workflow that benefits from Langfuse prompt versioning (separate from per-call `add-ai-capability`).
- A task where the user might want to swap the model (Sonnet ↔ Opus) per environment.

## Inputs

- Goal in one sentence.
- Success criteria: what does "done" look like (output shape, max wall time, max tool calls).
- Constraints: what the agent must NEVER do (e.g. "never call `deleteBeneficiary`", "never expose PII to the model").
- Tools: a list of typed Zod function schemas with their handler implementations.
- Model: `claude-sonnet-4-5` (default) or `claude-opus-4-1` (long-horizon planning).

## Output

- `apps/web/src/server/agents/<name>.ts` — the agent module (system prompt + tool defs + loop).
- `apps/web/src/server/agents/<name>.test.ts` — eval cases (happy + 2 adversarial).
- A Langfuse prompt record (created by the script in step 2) versioned `v1`.
- A route handler or server action that exposes the agent (caller decides).

## Workflow

1. **Define the loop contract** — write down:
   - `maxToolCalls: 6` (default; bump only with reason).
   - `maxTokens: 50_000` (input + output budget).
   - `maxWallMs: 30_000` (server-side timeout; Next.js will 504 if exceeded).
   - `model: 'claude-sonnet-4-5'` unless the agent plans across 5+ distinct steps.
   - `bannedTools: ['deleteBeneficiary', ...]` — enforced in the dispatcher regardless of the model.
2. **Author the system prompt** in Langfuse (don't inline it in code):
   ```ts
   import { Langfuse } from '@langfuse/client';
   const langfuse = new Langfuse();
   const prompt = await langfuse.getPrompt('<agent-name>', /* version */ undefined, { type: 'chat' });
   ```
   Tag the prompt with `owner=<team>`, `task=<agent-name>`, `risk=pii-safe|pii-allowed`. The first deploy uses version 1; future edits bump it.
3. **Define tools** — one Zod schema per tool, exported from `apps/web/src/server/agents/<name>/tools/`:
   ```ts
   import { z } from 'zod';
   export const searchBeneficiaries = {
     name: 'searchBeneficiaries',
     description: 'Search beneficiaries by name fragment. Returns up to 10 ids.',
     input_schema: z.object({
       query: z.string().min(2).max(100),
     }),
     handler: async ({ query }) => prisma.beneficiary.findMany({ where: { ... }, take: 10 }),
   };
   ```
   PII tools (`getBeneficiary`, `getDocument`) are marked with `pii: true` and the dispatcher redacts their inputs from the Langfuse trace.
4. **Write the loop** — `apps/web/src/server/agents/<name>.ts`:
   ```ts
   const ANTHROPIC = new Anthropic();
   export async function runAgentTask(input: AgentInput): Promise<AgentOutput> {
     const messages: MessageParam[] = [{ role: 'user', content: input.userMessage }];
     let totalInputTokens = 0;
     let totalOutputTokens = 0;
     for (let i = 0; i < MAX_TOOL_CALLS; i++) {
       const res = await ANTHROPIC.messages.create({
         model: MODEL,
         max_tokens: 4096,
         system: prompt.compile({ input }),
         tools: toolSchemas,
         messages,
       });
       totalInputTokens += res.usage.input_tokens;
       totalOutputTokens += res.usage.output_tokens;
       if (res.stop_reason === 'end_turn') return parseFinal(res);
       if (res.stop_reason !== 'tool_use') throw new AgentError(`Unexpected stop_reason: ${res.stop_reason}`);
       // dispatch all tool calls in this turn (parallel-safe)
       const results = await Promise.all(res.content.filter(isToolUse).map(dispatch));
       messages.push(...res.content, ...results.map(toolResultBlock));
       if (totalInputTokens + totalOutputTokens > MAX_TOKENS) throw new AgentError('Token budget exceeded');
     }
     throw new AgentError('Tool-call limit exceeded');
   }
   ```
5. **PII redaction at the dispatcher** — the dispatcher wraps each tool handler:
   ```ts
   async function dispatch(toolUse) {
     if (BANNED.has(toolUse.name)) throw new AgentError(`Tool ${toolUse.name} is banned`);
     const tool = tools[toolUse.name];
     const safeInput = tool.pii ? toolUse.input : redact(toolUse.input); // strip emails, phones, names
     const out = await tool.handler(safeInput);
     return { tool_use_id: toolUse.id, content: JSON.stringify(tool.pii ? out : redact(out)) };
   }
   ```
6. **Evals** — `apps/web/src/server/agents/<name>.test.ts` must cover:
   - **Happy path** — single tool call → final answer.
   - **Multi-step** — 3+ tool calls in a chain (verify ordering via `messages` snapshot).
   - **Adversarial** — model tries to call a banned tool → `AgentError` thrown.
   - **Budget** — force the loop to exceed `maxToolCalls` → throws.
   Stub the Anthropic client with `vi.mock('@anthropic-ai/sdk', ...)`; do not hit the real API in CI.
7. **Expose** — wire the agent behind a Route Handler or Server Action at the caller's preferred path. Apply `withAuth(...)` with the right roles.

## Project Conventions

- **PII by default is redacted.** Only tools explicitly marked `pii: true` see raw data. When in doubt, mark `pii: false` and ask later.
- **Prompts live in Langfuse, not in code.** Inlining a prompt is a code-review red flag; bump a version instead.
- **One agent per file.** If `<name>.ts` exceeds ~300 lines, split the tools into `<name>/tools/`.
- **Banned tools are enforced twice** — once in the dispatcher (defense in depth), once via the tool schema's `description` (model-side discouragement).
- **Traces are mandatory** — every call to `ANTHROPIC.messages.create` is wrapped in a Langfuse generation, even in dev. Skip only with a `// AI: skip trace in <reason>` comment.
- **Never `await` a tool handler in series if they're independent.** The dispatcher fans out in parallel.
- **System prompt is plain text** — no XML, no markdown, no roleplay framing. Anthropic's tool-use docs are explicit: terse, declarative prompts beat clever ones.

## Anti-Patterns

- ❌ Re-implementing the loop in every agent — there's a base class at `apps/web/src/server/agents/_base.ts` (when it exists); inherit from it.
- ❌ Letting the model see raw beneficiary data because "the tool returns it anyway" — the dispatcher must redact.
- ❌ One giant `try/catch` around the loop — each tool call gets its own try so one failure doesn't poison the trace.
- ❌ Hardcoding `model: 'claude-sonnet-4-5'` — read it from `process.env.AGENT_MODEL` so staging can override.

## Reference

- Anthropic tool use: https://docs.anthropic.com/en/docs/build-with-claude/tool-use
- SDK: `@anthropic-ai/sdk@0.96` (root `package.json`)
- Langfuse client: `apps/web/src/server/observability/langfuse.ts`
- One-shot counterpart: `.claude/skills/add-ai-capability/SKILL.md`
- Project safety: `AGENTS.md` (root) — "AI operational layer"
