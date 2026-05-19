import type { RequestContext } from '../http/context';
import { ForbiddenError, BadRequestError } from '../http/errors';
import { enforce as aclEnforce } from '../auth/acl';
import { llm } from '../ai/client';
import { getLangfuse } from '../ai/langfuse';
import {
  systemPrompt,
  userPrompt,
  outputSchema,
  type SupportBotClarifyInput,
  type SupportBotClarifyOutput,
} from '../ai/prompts/support-bot';

function logPrompt(
  ctx: RequestContext,
  entry: {
    feature: string;
    model: string;
    inputTokens: number;
    outputTokens: number;
    durationMs: number;
    status: 'ok' | 'error';
  },
): void {
  ctx.prisma.ai_prompt_log
    .create({
      data: {
        userId: ctx.user?.id,
        officeId: ctx.user?.officeIds?.[0],
        feature: entry.feature,
        model: entry.model,
        inputTokens: entry.inputTokens,
        outputTokens: entry.outputTokens,
        durationMs: entry.durationMs,
        status: entry.status,
      },
    })
    .catch((err: unknown) => ctx.logger.warn({ err }, 'ai: prompt log write failed'));

  const lf = getLangfuse();
  if (lf) {
    const trace = lf.trace({ name: entry.feature, userId: ctx.user?.id });
    trace.generation({
      name: entry.feature,
      model: entry.model,
      usage: { promptTokens: entry.inputTokens, completionTokens: entry.outputTokens },
      endTime: new Date(),
      statusMessage: entry.status,
    });
    void lf.flushAsync().catch((err: unknown) => ctx.logger.warn({ err }, 'langfuse: flush failed'));
  }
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

export async function getClarifyingQuestions(
  ctx: RequestContext,
  roles: string[],
  params: SupportBotClarifyInput,
): Promise<SupportBotClarifyOutput> {
  if (!(await aclEnforce(roles, 'ai:*', 'read'))) {
    throw new ForbiddenError('ai_read_denied');
  }

  const userMsg = userPrompt(params);
  const t0 = Date.now();
  const result = await llm().complete({
    system: systemPrompt,
    user: userMsg,
    json: true,
    maxTokens: 200,
  });
  logPrompt(ctx, {
    feature: 'support-bot-clarify',
    model: result.model,
    inputTokens: result.usage?.inputTokens ?? 0,
    outputTokens: result.usage?.outputTokens ?? 0,
    durationMs: Date.now() - t0,
    status: 'ok',
  });

  const parsed = tryExtractJson(result.text);
  if (!parsed) {
    ctx.logger.warn({}, 'support-bot-clarify: non-JSON response, using fallback questions');
    return {
      questions: [
        'What steps did you follow before the issue occurred?',
        'What did you expect to happen vs what actually happened?',
        'Does this happen every time or only occasionally?',
      ],
    };
  }

  const validated = outputSchema.safeParse(parsed);
  if (!validated.success) {
    throw new BadRequestError('ai_invalid_response');
  }

  ctx.logger.info({ model: result.model, q: validated.data.questions.length }, 'ai.supportBotClarify');
  return validated.data;
}
