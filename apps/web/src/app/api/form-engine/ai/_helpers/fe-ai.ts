/**
 * Shared helpers for Form Engine AI Route Handlers.
 *
 * Wraps the llm() client with:
 *  - AI spend logging to `ai_prompt_log` with surface="form-engine"
 *  - JSON fence stripping
 *  - Standard error handling
 */
import type { RequestContext } from '@/server/http/context';
import { llm } from '@/server/ai/client';

export interface FEAiCallOptions {
  system: string;
  user: string;
  promptId: string;
  feature: string;
  maxTokens?: number;
}

/** Strip markdown JSON fences the model may emit despite instructions. */
export function stripFence(raw: string): string {
  return raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```\s*$/, '').trim();
}

/**
 * Call the LLM and log spend to ai_prompt_log with surface="form-engine".
 * Returns the raw text response.
 */
export async function feAiComplete(
  ctx: RequestContext,
  opts: FEAiCallOptions,
): Promise<string> {
  const t0 = Date.now();
  let status: 'ok' | 'error' = 'ok';
  let inputTokens = 0;
  let outputTokens = 0;
  let model = 'unknown';

  try {
    const result = await llm().complete({
      system: opts.system,
      user: opts.user,
      json: true,
      maxTokens: opts.maxTokens,
    });
    model = result.model;
    inputTokens = result.usage?.inputTokens ?? 0;
    outputTokens = result.usage?.outputTokens ?? 0;
    return result.text;
  } catch (err) {
    status = 'error';
    throw err;
  } finally {
    const durationMs = Date.now() - t0;
    ctx.prisma.ai_prompt_log
      .create({
        data: {
          userId: ctx.user?.id,
          officeId: ctx.user?.officeIds?.[0],
          feature: `form-engine:${opts.feature}`,
          model,
          inputTokens,
          outputTokens,
          durationMs,
          status,
        },
      })
      .catch((e: unknown) => ctx.logger.warn({ err: e, promptId: opts.promptId }, 'fe-ai: prompt log write failed'));
  }
}
