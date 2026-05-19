import type { RequestContext } from '../http/context';
import { ForbiddenError } from '../http/errors';
import { enforce as aclEnforce } from '../auth/acl';
import { llm } from '../ai/client';
import { getLangfuse } from '../ai/langfuse';
import {
  systemPrompt,
  userPrompt,
  outputSchema,
  type AnomalyDetectInput as PromptInput,
  type AnomalyDetectOutput,
} from '../ai/prompts/anomaly-detect';

// PII tokens that must not reach the LLM.
const PII_KEY_TOKENS = ['password', 'token', 'secret', 'apikey', 'api_key', 'ssn', 'dob', 'birth'] as const;

function stripPii(values: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(values)) {
    const low = k.toLowerCase();
    if (PII_KEY_TOKENS.some((t) => low.includes(t))) continue;
    out[k] = v;
  }
  return out;
}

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
    const trace = lf.trace({
      name: entry.feature,
      userId: ctx.user?.id,
      metadata: { officeId: ctx.user?.officeIds?.[0] },
    });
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

interface ConflictRow {
  field: string;
  existingId: string;
  existingLabel?: string;
}

async function findConflicts(
  ctx: RequestContext,
  entityType: string,
  fields: Record<string, unknown>,
): Promise<ConflictRow[]> {
  if (entityType !== 'beneficiary') return [];

  const conflicts: ConflictRow[] = [];
  const { email, username } = fields as { email?: string; username?: string };

  if (email && typeof email === 'string' && email.length > 0) {
    const existing = await ctx.prisma.beneficiary.findFirst({
      where: { email, softDelete: false },
      select: { id: true, firstName: true, lastName: true },
    });
    if (existing) {
      conflicts.push({
        field: 'email',
        existingId: existing.id,
        existingLabel: [existing.firstName, existing.lastName].filter(Boolean).join(' ') || existing.id,
      });
    }
  }

  if (username && typeof username === 'string' && username.length > 0) {
    const existing = await ctx.prisma.beneficiary.findFirst({
      where: { username, softDelete: false },
      select: { id: true, firstName: true, lastName: true },
    });
    if (existing) {
      conflicts.push({
        field: 'username',
        existingId: existing.id,
        existingLabel: [existing.firstName, existing.lastName].filter(Boolean).join(' ') || existing.id,
      });
    }
  }

  // Check objectField.nationalId if present
  const objectField = fields['objectField'] as Record<string, unknown> | undefined;
  const nationalId = objectField?.['nationalId'] as string | undefined;
  if (nationalId && nationalId.length > 0) {
    const existing = await ctx.prisma.beneficiary.findFirst({
      where: {
        objectField: { path: ['nationalId'], equals: nationalId },
        softDelete: false,
      },
      select: { id: true, firstName: true, lastName: true },
    });
    if (existing) {
      conflicts.push({
        field: 'nationalId',
        existingId: existing.id,
        existingLabel: [existing.firstName, existing.lastName].filter(Boolean).join(' ') || existing.id,
      });
    }
  }

  return conflicts;
}

export interface AnomalyDetectParams {
  entityType: string;
  fields: Record<string, unknown>;
  language?: string;
}

export async function detectAnomalies(
  ctx: RequestContext,
  roles: string[],
  params: AnomalyDetectParams,
): Promise<AnomalyDetectOutput> {
  if (!(await aclEnforce(roles, 'ai:*', 'read'))) {
    throw new ForbiddenError('ai_read_denied');
  }

  const safeFields = stripPii(params.fields);
  const conflicts = await findConflicts(ctx, params.entityType, params.fields);

  // Short-circuit: if there are no conflicts and the fields look normal, skip LLM
  // to stay well under the 2s budget. Return DB-derived warnings directly.
  if (conflicts.length > 0 && Object.keys(safeFields).length === 0) {
    return {
      warnings: conflicts.map((c) => ({
        field: c.field,
        message: `Duplicate value — matches record ${c.existingLabel ?? c.existingId}`,
        severity: 'high' as const,
      })),
    };
  }

  const promptInput: PromptInput = {
    entityType: params.entityType,
    fields: safeFields,
    conflicts,
    language: params.language,
  };

  const userMsg = userPrompt(promptInput);
  const t0 = Date.now();
  const result = await llm().complete({
    system: systemPrompt,
    user: userMsg,
    json: true,
    maxTokens: 400,
  });
  logPrompt(ctx, {
    feature: 'anomaly-detect',
    model: result.model,
    inputTokens: result.usage?.inputTokens ?? 0,
    outputTokens: result.usage?.outputTokens ?? 0,
    durationMs: Date.now() - t0,
    status: 'ok',
  });

  const parsed = tryExtractJson(result.text);
  if (!parsed) {
    ctx.logger.warn({ entityType: params.entityType }, 'anomaly-detect: non-JSON response');
    return { warnings: [] };
  }

  const validated = outputSchema.safeParse(parsed);
  if (!validated.success) {
    ctx.logger.warn({ err: validated.error.flatten() }, 'anomaly-detect: schema mismatch');
    return { warnings: [] };
  }

  ctx.logger.info(
    { entityType: params.entityType, model: result.model, warnings: validated.data.warnings?.length ?? 0 },
    'ai.anomalyDetect',
  );
  return validated.data;
}
