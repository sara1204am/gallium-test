// Forge Stage 1 — Extract.
//
// Calls the LLM with the brief; parses the response as JSON; validates
// against `ForgeExtraction`. If validation fails, retries up to 3 times
// feeding the Zod error message back to the model — this is the "Zod retry
// ≤3" requirement in the spec.
import type { RequestContext } from '../../http/context';
import { BadRequestError } from '../../http/errors';
import { llm } from '../../ai/client';
import {
  meta,
  outputSchema,
  systemPrompt,
  userPrompt,
} from '../../ai/prompts/forge-extract';
import type { ForgeExtraction } from './types';

function logPromptRow(
  ctx: RequestContext,
  entry: { durationMs: number; inputTokens: number; outputTokens: number; status: 'ok' | 'error'; model: string },
) {
  ctx.prisma.ai_prompt_log
    .create({
      data: {
        userId: ctx.user?.id,
        officeId: ctx.user?.officeIds?.[0],
        feature: 'forge-extract',
        surface: 'web',
        model: entry.model,
        inputTokens: entry.inputTokens,
        outputTokens: entry.outputTokens,
        durationMs: entry.durationMs,
        status: entry.status,
      },
    })
    .catch((err: unknown) => ctx.logger.warn({ err }, 'forge-extract: prompt log failed'));
}

function tryExtractJson(text: string): unknown | null {
  const trimmed = text.trim();
  const fence = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/);
  const candidate = (fence?.[1] ?? trimmed).trim();
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) return null;
  try {
    return JSON.parse(candidate.slice(start, end + 1));
  } catch {
    return null;
  }
}

export interface ExtractResult {
  extraction: ForgeExtraction;
  attempts: number;
  rawResponses: string[];
}

export async function extract(
  ctx: RequestContext,
  briefText: string,
): Promise<ExtractResult> {
  if (briefText.trim().length === 0) throw new BadRequestError('forge_brief_empty');

  let prevError: string | undefined;
  const rawResponses: string[] = [];

  for (let attempt = 1; attempt <= meta.maxRetries; attempt++) {
    const t0 = Date.now();
    const result = await llm().complete({
      system: systemPrompt,
      user: userPrompt(briefText, prevError),
      json: true,
      maxTokens: meta.maxOutputTokens,
    });
    rawResponses.push(result.text);
    logPromptRow(ctx, {
      durationMs: Date.now() - t0,
      inputTokens: result.usage?.inputTokens ?? 0,
      outputTokens: result.usage?.outputTokens ?? 0,
      status: 'ok',
      model: result.model,
    });

    const json = tryExtractJson(result.text);
    if (!json) {
      prevError = 'Response was not valid JSON.';
      ctx.logger.warn({ attempt }, 'forge.extract: non-JSON response, retrying');
      continue;
    }
    const parsed = outputSchema.safeParse(json);
    if (parsed.success) {
      // Cross-field sanity that Zod can't express directly.
      const invalidEnum = parsed.data.fields.find(
        (f) => f.type === 'enum' && (!f.enumValues || f.enumValues.length === 0),
      );
      const invalidRelation = parsed.data.fields.find(
        (f) => f.type === 'relation' && !f.relationTarget,
      );
      if (invalidEnum) {
        prevError = `Field "${invalidEnum.name}" is type=enum but enumValues is missing/empty.`;
        continue;
      }
      if (invalidRelation) {
        prevError = `Field "${invalidRelation.name}" is type=relation but relationTarget is missing.`;
        continue;
      }
      return { extraction: parsed.data, attempts: attempt, rawResponses };
    }
    prevError = parsed.error.issues
      .slice(0, 5)
      .map((i) => `${i.path.join('.')}: ${i.message}`)
      .join('; ');
    ctx.logger.warn({ attempt, prevError }, 'forge.extract: Zod failure, retrying');
  }

  throw new BadRequestError('forge_extract_invalid', { lastError: prevError, rawResponses });
}
