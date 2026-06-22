---
name: langfuse
description: Langfuse v3 for LLM observability. Use when tracing an Anthropic/OpenAI call, creating a dataset for evaluation, versioning a prompt, scoring a generation, or estimating cost per request. The project has @langfuse SDK 3.38 in both apps/web and apps/worker.
license: MIT
metadata:
  author: langfuse
  version: "3.0"
---

# Langfuse

The project has `langfuse@3.38` in both apps. Use it to **trace** every LLM call, **version** prompts, and **evaluate** outputs.

## When to Use

- Wrap an existing Anthropic/OpenAI call in a trace.
- Add a new prompt template with version control.
- Build an eval dataset for a capability.
- Compute cost / latency for a feature in production.

## Wrap a Call (Anthropic)

```ts
import Langfuse from 'langfuse'
import Anthropic from '@anthropic-ai/sdk'

const langfuse = new Langfuse()
const anthropic = new Anthropic()

export async function suggest(text: string) {
  const trace = langfuse.trace({ name: 'suggest', userId: 'user-123' })
  const span = trace.span({ name: 'anthropic.messages.create' })

  const res = await anthropic.messages.create({
    model: 'claude-sonnet-4-5',
    max_tokens: 1024,
    messages: [{ role: 'user', content: text }],
  })

  span.end({ output: res, usage: { input: res.usage.input_tokens, output: res.usage.output_tokens } })
  return res
}
```

## Prompt Versioning

```ts
const prompt = await langfuse.getPrompt('suggest.system', version: 2) // pin a version
// or: const prompt = await langfuse.getPrompt('suggest.system') // latest

const compiled = prompt.compile({ beneficiary: 'María', locale: 'es' })
```

In Langfuse UI, edit the prompt at any version. The compile output is plain text you pass to the model.

## Evals (Datasets)

1. Create a dataset in Langfuse UI: `evals/suggest-v1`.
2. Add items: `{ input: '...', expectedOutput: '...' }`.
3. Run an experiment:

```ts
const dataset = await langfuse.getDataset('suggest-v1')
for (const item of dataset.items) {
  const trace = langfuse.trace({ name: 'eval-run', metadata: { datasetItemId: item.id } })
  const output = await suggest(item.input)
  trace.generation({ name: 'predict', input: item.input, output })
  // optional score
  await langfuse.score({ traceId: trace.id, name: 'exact_match', value: item.expectedOutput === output ? 1 : 0 })
}
```

## Cost Tracking

`@langfuse` SDK reads `usage` from the model response. Set `modelName` on the generation so cost per model is computed:

```ts
trace.generation({ name: 'predict', model: 'claude-sonnet-4-5', usage: { promptTokens: 100, completionTokens: 50 } })
```

## Anti-Patterns

1. **Forgetting `await langfuse.flush()`** before the worker exits — pending traces are dropped. The SDK exposes `flush()`; call it on `SIGTERM`.
2. **Tracing PII** — `userId` is fine; don't put beneficiary names in `input`/`output`. Use IDs and join in the UI.
3. **One trace per call** — wrap a multi-step capability as one trace with multiple spans.
4. **Hardcoding prompt strings** — let Langfuse own the prompts so the version history is preserved.
5. **Not setting `metadata`** — add the feature name and route so you can filter in the UI.

## Environment

```bash
LANGFUSE_SECRET_KEY=sk-lf-...
LANGFUSE_PUBLIC_KEY=pk-lf-...
LANGFUSE_BASEURL=https://cloud.langfuse.com   # or self-host
```

Required in `apps/web/.env.local` and `apps/worker/.env`.

## Reference

- https://langfuse.com/docs
- Project: `apps/web/src/server/llm/`, `apps/worker/src/jobs/llm-*.job.ts`
