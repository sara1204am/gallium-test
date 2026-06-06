import { z } from 'zod';
import type { RequestContext } from '../http/context';
import { llm } from '../ai/client';
import type { DataImportQualityReport, ImportFieldDef } from '@ga10/shared/schemas/import-registry';

export const qualityReportSchema = z.object({
  completeness: z.record(z.string(), z.number().min(0).max(1)),
  anomalies: z.array(
    z.object({
      field: z.string(),
      type: z.enum(['wrong_format', 'unusual_value', 'outlier', 'enum_violation']),
      count: z.number().int().nonnegative(),
      examples: z.array(z.string()).max(5),
      suggestion: z.string().max(500),
    }),
  ),
  typeCoercion: z
    .array(
      z.object({
        field: z.string(),
        detectedType: z.string(),
        sampleValues: z.array(z.string()).max(5),
        suggestedFormat: z.string().max(200),
      }),
    )
    .optional(),
  summary: z.string().max(1000),
});

const AI_TIMEOUT_MS = 3_000;

export interface QualityReportInput {
  fileSample: Array<Record<string, string>>;
  fields: ImportFieldDef[];
  catalogs?: Record<string, string[]>;
}

function computeCompleteness(
  sample: Array<Record<string, string>>,
  fields: ImportFieldDef[],
): Record<string, number> {
  const result: Record<string, number> = {};
  if (sample.length === 0) {
    for (const f of fields) result[f.name] = 0;
    return result;
  }
  for (const f of fields) {
    let filled = 0;
    for (const row of sample) {
      const v = row[f.name];
      if (v != null && String(v).trim() !== '') filled++;
    }
    result[f.name] = filled / sample.length;
  }
  return result;
}

function deterministicFallback(input: QualityReportInput): DataImportQualityReport {
  return {
    completeness: computeCompleteness(input.fileSample, input.fields),
    anomalies: [],
    summary: 'AI quality report unavailable — returning completeness only.',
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
    .catch((err: unknown) => ctx.logger.warn({ err, feature }, 'ai-quality: log write failed'));
}

export async function generateQualityReport(
  ctx: RequestContext,
  input: QualityReportInput,
): Promise<DataImportQualityReport> {
  const base = deterministicFallback(input);

  if (input.fileSample.length === 0 || input.fields.length === 0) {
    return base;
  }

  const t0 = Date.now();
  const sample = input.fileSample.slice(0, 50);

  const system =
    'You are a data quality analyst. Given a sample of CSV rows and the target field schema, return a JSON quality report describing completeness, anomalies, and type-coercion hints. Be concise and specific.';
  const user = JSON.stringify({
    fields: input.fields.map((f) => ({ name: f.name, type: f.type, required: !!f.required })),
    sample,
    catalogs: input.catalogs ?? {},
  });

  try {
    const res = await withTimeout(
      llm().complete({ system, user, json: true, maxTokens: 1500 }),
      AI_TIMEOUT_MS,
    );
    if (!res) {
      logAiUsage(ctx, 'data_import.quality_report', {
        model: 'timeout',
        inputTokens: 0,
        outputTokens: 0,
        durationMs: Date.now() - t0,
        status: 'error',
      });
      return base;
    }

    logAiUsage(ctx, 'data_import.quality_report', {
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
    const validated = qualityReportSchema.safeParse(parsed);
    if (!validated.success) {
      ctx.logger.warn({ err: validated.error.flatten() }, 'ai-quality: schema mismatch');
      return base;
    }
    return validated.data;
  } catch (err) {
    logAiUsage(ctx, 'data_import.quality_report', {
      model: 'error',
      inputTokens: 0,
      outputTokens: 0,
      durationMs: Date.now() - t0,
      status: 'error',
    });
    ctx.logger.warn({ err }, 'ai-quality: LLM call failed');
    return base;
  }
}
