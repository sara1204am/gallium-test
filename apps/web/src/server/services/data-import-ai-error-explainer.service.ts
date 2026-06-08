import { z } from 'zod';
import type { RequestContext } from '../http/context';
import { llm } from '../ai/client';
import type {
  DataImportErrorExplanation,
  DataImportRowError,
  ImportFieldDef,
} from '@ga10/shared/schemas/import-registry';

export const errorExplanationSchema = z.object({
  explanations: z.array(
    z.object({
      pattern: z.string().max(200),
      affectedRows: z.number().int().nonnegative(),
      examples: z
        .array(
          z.object({
            rowIndex: z.number().int().nonnegative(),
            problematicValue: z.string().max(500),
            explanation: z.string().max(500),
            suggestion: z.string().max(500).optional(),
          }),
        )
        .max(5),
      fixableAutomatically: z.boolean(),
      fixSuggestion: z.string().max(500).optional(),
    }),
  ),
  overallSummary: z.string().max(1000),
});

const AI_TIMEOUT_MS = 3_000;

export interface ErrorExplainerInput {
  errors: Array<{ rowIndex: number; fieldErrors: DataImportRowError[]; rawRow: Record<string, string> }>;
  fields: ImportFieldDef[];
  catalogs?: Record<string, string[]>;
}

function deterministicFallback(
  input: ErrorExplainerInput,
): DataImportErrorExplanation {
  const grouped = new Map<string, { count: number; example: { rowIndex: number; problematicValue: string } | null }>();
  for (const row of input.errors) {
    for (const fe of row.fieldErrors) {
      const key = `${fe.field}:${fe.code}`;
      const entry = grouped.get(key) ?? { count: 0, example: null };
      entry.count++;
      if (!entry.example) {
        const value = row.rawRow[fe.field] ?? '';
        entry.example = { rowIndex: row.rowIndex, problematicValue: String(value) };
      }
      grouped.set(key, entry);
    }
  }
  const explanations = [...grouped.entries()].map(([key, info]) => {
    const [field, code] = key.split(':');
    return {
      pattern: `${field} → ${code}`,
      affectedRows: info.count,
      examples: info.example
        ? [{ rowIndex: info.example.rowIndex, problematicValue: info.example.problematicValue, explanation: `${code} on ${field}` }]
        : [],
      fixableAutomatically: code === 'invalid_email_format' || code === 'invalid_phone_format',
      fixSuggestion:
        code === 'invalid_email_format'
          ? 'Trim whitespace and lowercase; reject if still invalid.'
          : code === 'invalid_phone_format'
            ? 'Strip non-digit characters except leading +.'
            : undefined,
    };
  });
  return {
    explanations,
    overallSummary: `${input.errors.length} row(s) with errors across ${grouped.size} pattern(s).`,
  };
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T | null> {
  return Promise.race<T | null>([
    p,
    new Promise<T | null>((resolve) => setTimeout(() => resolve(null), ms)),
  ]);
}

function logAiUsage(
  ctx: RequestContext,
  feature: string,
  entry: { model: string; inputTokens: number; outputTokens: number; durationMs: number; status: 'ok' | 'error' },
): void {
  ctx.prisma.ai_prompt_log
    .create({
      data: {
        userId: ctx.user?.id ?? null,
        officeId: ctx.user?.officeIds?.[0] ?? null,
        feature,
        surface: 'data_import',
        model: entry.model,
        inputTokens: entry.inputTokens,
        outputTokens: entry.outputTokens,
        durationMs: entry.durationMs,
        status: entry.status,
      },
    })
    .catch((err: unknown) => ctx.logger.warn({ err, feature }, 'ai-error-explainer: log write failed'));
}

export async function explainErrors(
  ctx: RequestContext,
  input: ErrorExplainerInput,
): Promise<DataImportErrorExplanation> {
  const base = deterministicFallback(input);

  if (input.errors.length === 0) {
    return { explanations: [], overallSummary: 'No errors to explain.' };
  }

  const t0 = Date.now();

  const system =
    'You are a data import troubleshooting assistant. Group similar errors into patterns and suggest fixes. Return JSON only.';
  const user = JSON.stringify({
    fields: input.fields.map((f) => ({ name: f.name, type: f.type })),
    errors: input.errors.slice(0, 50),
    catalogs: input.catalogs ?? {},
  });

  try {
    const res = await withTimeout(
      llm().complete({ system, user, json: true, maxTokens: 1200 }),
      AI_TIMEOUT_MS,
    );
    if (!res) {
      logAiUsage(ctx, 'data_import.error_explainer', {
        model: 'timeout',
        inputTokens: 0,
        outputTokens: 0,
        durationMs: Date.now() - t0,
        status: 'error',
      });
      return base;
    }

    logAiUsage(ctx, 'data_import.error_explainer', {
      model: res.model,
      inputTokens: res.usage?.inputTokens ?? 0,
      outputTokens: res.usage?.outputTokens ?? 0,
      durationMs: Date.now() - t0,
      status: 'ok',
    });

    let parsed: unknown;
    try {
      const text = res.text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```\s*$/, '');
      parsed = JSON.parse(text);
    } catch {
      return base;
    }
    const validated = errorExplanationSchema.safeParse(parsed);
    if (!validated.success) {
      ctx.logger.warn({ err: validated.error.flatten() }, 'ai-error-explainer: schema mismatch');
      return base;
    }
    return validated.data;
  } catch (err) {
    logAiUsage(ctx, 'data_import.error_explainer', {
      model: 'error',
      inputTokens: 0,
      outputTokens: 0,
      durationMs: Date.now() - t0,
      status: 'error',
    });
    ctx.logger.warn({ err }, 'ai-error-explainer: LLM call failed');
    return base;
  }
}
