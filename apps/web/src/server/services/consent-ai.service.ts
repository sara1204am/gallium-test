// Consent AI service — draft, improve, GDPR-audit, translate.
// All four require `consent:*:write`, call the shared LLM client with JSON
// output, and validate the response against the prompt's Zod schema.
import type { z } from 'zod';
import type { RequestContext } from '../http/context';
import { BadRequestError, ForbiddenError } from '../http/errors';
import { enforce } from '../auth/acl';
import { llm } from '../ai/client';
import * as draftPrompt from '../ai/prompts/consent-draft';
import * as improvePrompt from '../ai/prompts/consent-improve';
import * as auditPrompt from '../ai/prompts/consent-audit';
import * as translatePrompt from '../ai/prompts/consent-translate';

async function requireConsentWrite(ctx: RequestContext): Promise<void> {
  const roles = ctx.user?.roles ?? [];
  if (!(await enforce(roles, 'consent:*', 'write'))) throw new ForbiddenError('forbidden');
}

// Tolerant JSON extraction — strips code fences / surrounding prose if present.
function tryExtractJson(text: string): unknown {
  const trimmed = text.trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    const start = trimmed.indexOf('{');
    const end = trimmed.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(trimmed.slice(start, end + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

function logPrompt(
  ctx: RequestContext,
  feature: string,
  result: { model: string; usage?: { inputTokens: number; outputTokens: number } },
  durationMs: number,
): void {
  ctx.prisma.ai_prompt_log
    .create({
      data: {
        userId: ctx.user?.id,
        officeId: ctx.user?.officeIds?.[0],
        feature,
        model: result.model,
        inputTokens: result.usage?.inputTokens ?? 0,
        outputTokens: result.usage?.outputTokens ?? 0,
        durationMs,
        status: 'ok',
      },
    })
    .catch((err: unknown) => ctx.logger.warn({ err }, 'consent-ai: prompt log write failed'));
}

async function runJson<T>(
  ctx: RequestContext,
  feature: string,
  system: string,
  user: string,
  schema: z.ZodType<T>,
): Promise<T> {
  const t0 = Date.now();
  const result = await llm().complete({ system, user, json: true });
  logPrompt(ctx, feature, result, Date.now() - t0);
  const parsed = tryExtractJson(result.text);
  if (!parsed) {
    ctx.logger.warn({ preview: result.text.slice(0, 400), model: result.model }, `${feature}: non-JSON`);
    throw new BadRequestError('ai_invalid_response');
  }
  const validated = schema.safeParse(parsed);
  if (!validated.success) {
    ctx.logger.warn({ details: validated.error.flatten(), model: result.model }, `${feature}: schema fail`);
    throw new BadRequestError('ai_invalid_response');
  }
  return validated.data;
}

export async function aiDraftAgreement(
  ctx: RequestContext,
  input: draftPrompt.ConsentDraftInput,
): Promise<draftPrompt.ConsentDraftOutput> {
  await requireConsentWrite(ctx);
  return runJson(
    ctx,
    'consent-draft',
    draftPrompt.systemPrompt,
    draftPrompt.userPrompt(input),
    draftPrompt.outputSchema,
  );
}

export async function aiImproveContent(
  ctx: RequestContext,
  input: improvePrompt.ConsentImproveInput,
): Promise<improvePrompt.ConsentImproveOutput> {
  await requireConsentWrite(ctx);
  return runJson(
    ctx,
    'consent-improve',
    improvePrompt.systemPrompt,
    improvePrompt.userPrompt(input),
    improvePrompt.outputSchema,
  );
}

export async function aiAuditContent(
  ctx: RequestContext,
  input: auditPrompt.ConsentAuditInput,
): Promise<auditPrompt.ConsentAuditOutput> {
  await requireConsentWrite(ctx);
  return runJson(
    ctx,
    'consent-audit',
    auditPrompt.systemPrompt,
    auditPrompt.userPrompt(input),
    auditPrompt.outputSchema,
  );
}

export async function aiTranslateContent(
  ctx: RequestContext,
  input: translatePrompt.ConsentTranslateInput,
): Promise<translatePrompt.ConsentTranslateOutput> {
  await requireConsentWrite(ctx);
  return runJson(
    ctx,
    'consent-translate',
    translatePrompt.systemPrompt,
    translatePrompt.userPrompt(input),
    translatePrompt.outputSchema,
  );
}
