// AI service — auto-suggest, i18n translation, and record explanation.
import type { RequestContext } from '../http/context';
import { BadRequestError, ForbiddenError } from '../http/errors';
import { enforce as aclEnforce } from '../auth/acl';
import { llm } from '../ai/client';
import { getLangfuse } from '../ai/langfuse';
import type { TranslateInput } from '../http/schemas/ai';
import {
  systemPrompt,
  userPrompt,
  outputSchema,
  type AutoSuggestInput,
  type AutoSuggestOutput,
} from '../ai/prompts/auto-suggest';

// ─── Prompt log helper ────────────────────────────────────────────────────────
// Fire-and-forget: never blocks the response; failure is swallowed + logged.
function logPrompt(
  ctx: RequestContext,
  entry: {
    feature: string;
    model: string;
    inputTokens: number;
    outputTokens: number;
    durationMs: number;
    status: 'ok' | 'error';
    // Optional prompt text for Langfuse tracing. Must already have PII stripped.
    input?: string;
    output?: string;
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
      metadata: { officeId: ctx.user?.officeIds?.[0], status: entry.status },
    });
    trace.generation({
      name: entry.feature,
      model: entry.model,
      input: entry.input,
      output: entry.output,
      usage: { promptTokens: entry.inputTokens, completionTokens: entry.outputTokens },
      endTime: new Date(),
      statusMessage: entry.status,
    });
    void lf.flushAsync().catch((err: unknown) => ctx.logger.warn({ err }, 'langfuse: flush failed'));
  }
}

// Keys whose values we never forward to an LLM. Matches the redact list
// in src/server/logger.ts plus a few form-field heuristics. Compared
// case-insensitively + as substrings (any key containing these tokens is
// dropped).
const PII_KEY_TOKENS = ['password', 'token', 'secret', 'apikey', 'api_key', 'ssn', 'tax_id', 'dob', 'birth'] as const;

function stripPii(values: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(values)) {
    const low = k.toLowerCase();
    if (PII_KEY_TOKENS.some((t) => low.includes(t))) continue;
    out[k] = v;
  }
  return out;
}

export interface AutoSuggestParams {
  fieldKey: string;
  fieldLabel?: string;
  fieldType: string;
  currentValue?: string;
  context?: Record<string, unknown>;
  recentValues?: string[];
  language?: string;
}

export async function autoSuggest(
  ctx: RequestContext,
  roles: string[],
  params: AutoSuggestParams,
): Promise<AutoSuggestOutput> {
  if (!(await aclEnforce(roles, 'ai:*', 'read'))) {
    throw new ForbiddenError('ai_read_denied');
  }

  const input: AutoSuggestInput = {
    fieldKey: params.fieldKey,
    fieldLabel: params.fieldLabel,
    fieldType: params.fieldType,
    currentValue: params.currentValue ?? '',
    context: stripPii(params.context ?? {}),
    recentValues: params.recentValues,
    language: params.language,
  };

  const t0 = Date.now();
  const userMsg = userPrompt(input);
  const result = await llm().complete({
    system: systemPrompt,
    user: userMsg,
    json: true,
    // Let env.AI_MAX_OUTPUT_TOKENS govern — reasoning models need headroom.
  });
  logPrompt(ctx, {
    feature: 'auto-suggest',
    model: result.model,
    inputTokens: result.usage?.inputTokens ?? 0,
    outputTokens: result.usage?.outputTokens ?? 0,
    durationMs: Date.now() - t0,
    status: 'ok',
    input: userMsg,
    output: result.text,
  });

  const parsedJson = tryExtractJson(result.text);
  if (!parsedJson) {
    ctx.logger.warn(
      { preview: result.text.slice(0, 400), model: result.model },
      'ai.autoSuggest: model returned non-JSON',
    );
    throw new BadRequestError('ai_invalid_response');
  }

  const validated = outputSchema.safeParse(parsedJson);
  if (!validated.success) {
    ctx.logger.warn(
      { details: validated.error.flatten(), preview: result.text.slice(0, 400), model: result.model },
      'ai.autoSuggest: response failed schema',
    );
    throw new BadRequestError('ai_invalid_response');
  }

  ctx.logger.info(
    { field: params.fieldKey, model: result.model, usage: result.usage, suggestions: validated.data.suggestions.length },
    'ai.autoSuggest',
  );

  return validated.data;
}

// ─── i18n Translation ──────────────────────────────────────────────────────

const LOCALE_NAMES: Record<string, string> = {
  es: 'Spanish', fr: 'French', pt: 'Portuguese',
  de: 'German', it: 'Italian', ar: 'Arabic (Modern Standard)',
};

export interface TranslateResult {
  translations: Record<string, string>;
}

export async function translateStrings(
  ctx: RequestContext,
  roles: string[],
  params: TranslateInput,
): Promise<TranslateResult> {
  if (!(await aclEnforce(roles, 'ai:*', 'read'))) {
    throw new ForbiddenError('ai_read_denied');
  }

  const targetDescriptions = params.targetLocales
    .map((l) => `"${l}" (${LOCALE_NAMES[l] ?? l})`)
    .join(', ');

  const system = `You are a professional UI translator.
Return ONLY a JSON object. Keys are locale codes, values are the translated string.
Preserve any ICU MessageFormat placeholders like {count} or {name} verbatim.
Do not translate proper nouns like "Gallium".`;

  const user = `Translate the following English UI string to these locales: ${targetDescriptions}.
Source (key "${params.key}"): ${params.text}
Return format: { "es": "...", "fr": "...", ... }`;

  const t1 = Date.now();
  const result = await llm().complete({ system, user, json: true, maxTokens: 512 });
  logPrompt(ctx, {
    feature: 'translate',
    model: result.model,
    inputTokens: result.usage?.inputTokens ?? 0,
    outputTokens: result.usage?.outputTokens ?? 0,
    durationMs: Date.now() - t1,
    status: 'ok',
    input: user,
    output: result.text,
  });

  const parsed = tryExtractJson(result.text);
  if (!parsed || typeof parsed !== 'object') {
    ctx.logger.warn({ key: params.key, preview: result.text.slice(0, 200) }, 'ai.translate: non-JSON response');
    throw new BadRequestError('ai_invalid_response');
  }

  const translations: Record<string, string> = {};
  for (const locale of params.targetLocales) {
    const val = (parsed as Record<string, unknown>)[locale];
    if (typeof val === 'string') translations[locale] = val;
  }

  ctx.logger.info({ key: params.key, locales: params.targetLocales, model: result.model }, 'ai.translate');
  return { translations };
}

// ─── Record Explanation ────────────────────────────────────────────────────────

export interface ExplainParams {
  entityType: string;
  fields: Record<string, unknown>;
  language?: string;
}

export interface ExplainResult {
  explanation: string;
  model: string;
}

export async function explainRecord(
  ctx: RequestContext,
  roles: string[],
  params: ExplainParams,
): Promise<ExplainResult> {
  if (!(await aclEnforce(roles, 'ai:*', 'read'))) {
    throw new ForbiddenError('ai_read_denied');
  }

  const safeFields = stripPii(params.fields);
  const langName = LOCALE_NAMES[params.language ?? ''] ?? 'English';

  const system = `You are a concise data analyst. You receive fields from a ${params.entityType} record.
Write a short, plain-language summary (2–3 sentences) of what this record represents.
Highlight notable values, inactive status, or anomalies.
Respond in ${langName}. Do not invent details absent from the data.`;

  const user = `Record:\n${JSON.stringify(safeFields, null, 2)}`;

  const t2 = Date.now();
  const result = await llm().complete({ system, user, maxTokens: 300 });
  logPrompt(ctx, {
    feature: 'explain',
    model: result.model,
    inputTokens: result.usage?.inputTokens ?? 0,
    outputTokens: result.usage?.outputTokens ?? 0,
    durationMs: Date.now() - t2,
    status: 'ok',
    input: user,
    output: result.text,
  });

  ctx.logger.info({ entityType: params.entityType, model: result.model }, 'ai.explain');
  return { explanation: result.text, model: result.model };
}

// ─── Shared helpers ────────────────────────────────────────────────────────

// Some providers / models wrap JSON in ```fences``` or prepend prose. Strip
// the fence if present, then extract the first {...} block.
function tryExtractJson(text: string): unknown | null {
  const trimmed = text.trim();
  // 1. Fenced block?
  const fence = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/);
  const candidate = (fence?.[1] ?? trimmed).trim();
  // 2. First { ... } substring.
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) return null;
  try {
    return JSON.parse(candidate.slice(start, end + 1));
  } catch {
    return null;
  }
}
