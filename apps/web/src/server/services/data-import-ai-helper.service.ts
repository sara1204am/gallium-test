import type { RequestContext } from '../http/context';
import { llm } from '../ai/client';
import { aiEnv, hasAiKey } from '../ai/env';
import type { ImportFieldDef } from '@ga10/shared/schemas/import-registry';

const AI_TIMEOUT_MS = 3_000;

export interface NormalizeHeadersOptions {
  logUsage?: (entry: {
    inputTokens: number;
    outputTokens: number;
    model: string;
    durationMs: number;
    status: 'ok' | 'error';
  }) => void;
}

function defaultLogUsage(
  ctx: RequestContext,
  feature: string,
  entry: { inputTokens: number; outputTokens: number; model: string; durationMs: number; status: 'ok' | 'error' },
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
    .catch((err: unknown) => ctx.logger.warn({ err, feature }, 'ai-helper: log write failed'));
}

function normalize(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]/g, '');
}

export function heuristicAutoMap(
  columns: string[],
  fields: ImportFieldDef[],
): Record<string, string> {
  const mapping: Record<string, string> = {};
  for (const field of fields) {
    const fn = normalize(field.name);
    const match = columns.find(
      (c) => normalize(c) === fn || normalize(c).includes(fn.slice(0, 4)),
    );
    if (match) mapping[field.name] = match;
  }
  return mapping;
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T | null> {
  return Promise.race<T | null>([
    p,
    new Promise<T | null>((resolve) => setTimeout(() => resolve(null), ms)),
  ]);
}

function stripFence(raw: string): string {
  return raw
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```\s*$/, '')
    .trim();
}

export async function normalizeHeaders(
  ctx: RequestContext,
  headers: string[],
  fields: ImportFieldDef[],
  sampleRow: Record<string, string> = {},
  opts: NormalizeHeadersOptions = {},
): Promise<Record<string, string>> {
  const fallback = heuristicAutoMap(headers, fields);
  if (!hasAiKey()) return fallback;

  const fieldNames = fields.map((f) => f.name);
  const target = fields.map((f) => ({ name: f.name, type: f.type, label: f.label }));

  const system =
    'You are a CSV header normalization assistant. You map raw CSV column headers to canonical target field names. Return only JSON.';
  const user =
    `Given the target field names and a sample row, return a JSON object mapping target field names to raw column headers. ` +
    `Only include fields you are at least 80% confident about. If a column does not match any target field, omit it. ` +
    `Use header aliases, case-insensitive matches, and the sample values to disambiguate.\n\n` +
    `Target fields: ${JSON.stringify(target)}\nRaw columns: ${JSON.stringify(headers)}\nSample row values: ${JSON.stringify(sampleRow)}`;

  const log = opts.logUsage ?? ((e) => defaultLogUsage(ctx, 'data_import.header_normalization', e));
  const t0 = Date.now();

  try {
    const res = await withTimeout(
      llm().complete({ system, user, json: true, maxTokens: 600 }),
      AI_TIMEOUT_MS,
    );
    if (!res) {
      log({ inputTokens: 0, outputTokens: 0, model: 'timeout', durationMs: Date.now() - t0, status: 'error' });
      return fallback;
    }
    log({
      inputTokens: res.usage?.inputTokens ?? 0,
      outputTokens: res.usage?.outputTokens ?? 0,
      model: res.model,
      durationMs: Date.now() - t0,
      status: 'ok',
    });

    let parsed: unknown;
    try {
      parsed = JSON.parse(stripFence(res.text));
    } catch {
      return fallback;
    }
    if (!parsed || typeof parsed !== 'object') return fallback;
    const valid: Record<string, string> = {};
    for (const [field, col] of Object.entries(parsed as Record<string, unknown>)) {
      if (fieldNames.includes(field) && typeof col === 'string' && headers.includes(col)) {
        valid[field] = col;
      }
    }
    return Object.keys(valid).length > 0 ? valid : fallback;
  } catch (err) {
    log({
      inputTokens: 0,
      outputTokens: 0,
      model: aiEnv.AI_MODEL,
      durationMs: Date.now() - t0,
      status: 'error',
    });
    ctx.logger.warn({ err }, 'ai-helper: normalizeHeaders failed');
    return fallback;
  }
}
