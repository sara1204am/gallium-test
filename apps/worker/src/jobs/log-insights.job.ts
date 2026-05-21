// log-insights nightly job (Tier 3 — Monitoring & Logging).
//
// Reads aggregated counts over the last 24h from the four log tables and asks
// an LLM to summarize anomalies. Writes the resulting structured insight to
// `unified_application_log` with module='ai-insights', actionType='nightly-analysis'.
//
// This is invoked directly by the scheduler (no BullMQ queue / Worker) because
// it is a single, idempotent, system-wide task — the nightly AI eval job uses
// a queue only because the scheduler trigger and the work happen in different
// processes there. Here scheduler and worker are the same process.
//
// Budget note: `checkAiBudget` requires an office context (per-office monthly
// cap). The nightly run is system-wide and has no office, so we skip the call
// and rely on env-level controls (OPENAI_API_KEY presence) plus a small
// `max_completion_tokens` to bound cost. Documented in code.
import OpenAI from 'openai';
import { prisma } from '../prisma';
import { logger } from '../logger';
import { env } from '../env';
import { getLangfuse } from '../ai/langfuse';

const MAX_PROMPT_TOKENS_APPROX = 6000; // rough cap for compiled context
const TOP_ERRORS_LIMIT = 20;

interface CountByKey { key: string; count: number }

interface InsightAnalysis {
  summary: string;
  anomalies: Array<{ type: string; description: string }>;
  topModules: Array<{ module: string; count: number }>;
}

async function aggregateLast24h(from: Date, to: Date) {
  const [
    systemTotal,
    systemByStatus,
    auditTotal,
    auditByType,
    appTotal,
    appByLevel,
    appByModule,
    entityTotal,
    entityByOp,
    entityByModel,
    topErrors,
  ] = await Promise.all([
    prisma.system_log.count({ where: { createdAt: { gte: from, lte: to } } }),
    prisma.system_log.groupBy({
      by: ['statusCode'],
      where: { createdAt: { gte: from, lte: to } },
      _count: { _all: true },
    }),
    prisma.audit_access_log.count({ where: { createdAt: { gte: from, lte: to } } }),
    prisma.audit_access_log.groupBy({
      by: ['logType'],
      where: { createdAt: { gte: from, lte: to } },
      _count: { _all: true },
    }),
    prisma.unified_application_log.count({ where: { createdAt: { gte: from, lte: to } } }),
    prisma.unified_application_log.groupBy({
      by: ['level'],
      where: { createdAt: { gte: from, lte: to } },
      _count: { _all: true },
    }),
    prisma.unified_application_log.groupBy({
      by: ['module'],
      where: { createdAt: { gte: from, lte: to } },
      _count: { _all: true },
    }),
    prisma.entity_audit_log.count({ where: { createdAt: { gte: from, lte: to } } }),
    prisma.entity_audit_log.groupBy({
      by: ['operation'],
      where: { createdAt: { gte: from, lte: to } },
      _count: { _all: true },
    }),
    prisma.entity_audit_log.groupBy({
      by: ['model'],
      where: { createdAt: { gte: from, lte: to } },
      _count: { _all: true },
    }),
    prisma.system_log.groupBy({
      by: ['errorMessage'],
      where: {
        createdAt: { gte: from, lte: to },
        errorMessage: { not: null },
      },
      _count: { _all: true },
      orderBy: { _count: { errorMessage: 'desc' } },
      take: TOP_ERRORS_LIMIT,
    }),
  ]);

  const toCount = <T extends { _count: { _all: number } }>(
    rows: T[],
    extractor: (row: T) => string,
  ): CountByKey[] =>
    rows
      .map((r) => ({ key: extractor(r) ?? 'unknown', count: r._count._all }))
      .sort((a, b) => b.count - a.count);

  const appByModuleCounts = toCount(appByModule, (r) => r.module);

  return {
    range: { from, to },
    system: {
      total: systemTotal,
      byStatus: toCount(systemByStatus, (r) =>
        r.statusCode === null ? 'unknown' : String(r.statusCode),
      ),
    },
    audit: {
      total: auditTotal,
      byType: toCount(auditByType, (r) => r.logType),
    },
    app: {
      total: appTotal,
      byLevel: toCount(appByLevel, (r) => r.level ?? 'unknown'),
      byModule: appByModuleCounts,
    },
    entity: {
      total: entityTotal,
      byOperation: toCount(entityByOp, (r) => r.operation),
      byModel: toCount(entityByModel, (r) => r.model),
    },
    topErrors: topErrors
      .map((r) => ({ key: r.errorMessage ?? '', count: r._count._all }))
      .filter((r) => r.key.length > 0),
  };
}

type Aggregates = Awaited<ReturnType<typeof aggregateLast24h>>;

function buildPrompt(agg: Aggregates): { system: string; user: string } {
  const system =
    'You are an SRE assistant analyzing 24h of application log aggregates. ' +
    'Return ONLY a JSON object with this shape: ' +
    '{ "summary": string (≤ 600 chars), ' +
    '"anomalies": Array<{ "type": string, "description": string }> (≤ 5 items), ' +
    '"topModules": Array<{ "module": string, "count": number }> (top 5 by activity) }. ' +
    'Never invent counts — use only what is provided. If everything looks normal, return an empty anomalies array.';

  // Hardcap context — keep entry counts small so we stay under MAX_PROMPT_TOKENS_APPROX.
  const trim = <T>(arr: T[], n: number) => arr.slice(0, n);

  const userPayload = {
    range: { from: agg.range.from.toISOString(), to: agg.range.to.toISOString() },
    system: {
      total: agg.system.total,
      byStatus: trim(agg.system.byStatus, 20),
    },
    audit: {
      total: agg.audit.total,
      byType: trim(agg.audit.byType, 20),
    },
    app: {
      total: agg.app.total,
      byLevel: trim(agg.app.byLevel, 10),
      byModule: trim(agg.app.byModule, 30),
    },
    entity: {
      total: agg.entity.total,
      byOperation: trim(agg.entity.byOperation, 10),
      byModel: trim(agg.entity.byModel, 30),
    },
    topErrors: trim(agg.topErrors, TOP_ERRORS_LIMIT),
  };

  // Rough token budget guard — assume ~4 chars per token. Truncate the
  // serialized payload (top-N already small, but defensive).
  let user = JSON.stringify(userPayload);
  const maxChars = MAX_PROMPT_TOKENS_APPROX * 4;
  if (user.length > maxChars) user = user.slice(0, maxChars);
  return { system, user };
}

function parseAnalysis(raw: string, fallbackTop: CountByKey[]): InsightAnalysis {
  try {
    const parsed = JSON.parse(raw) as Partial<InsightAnalysis>;
    return {
      summary: typeof parsed.summary === 'string' ? parsed.summary : '',
      anomalies: Array.isArray(parsed.anomalies)
        ? parsed.anomalies
            .filter(
              (a): a is { type: string; description: string } =>
                !!a && typeof a === 'object' &&
                typeof (a as { type?: unknown }).type === 'string' &&
                typeof (a as { description?: unknown }).description === 'string',
            )
            .slice(0, 5)
        : [],
      topModules: Array.isArray(parsed.topModules)
        ? parsed.topModules
            .filter(
              (m): m is { module: string; count: number } =>
                !!m && typeof m === 'object' &&
                typeof (m as { module?: unknown }).module === 'string' &&
                typeof (m as { count?: unknown }).count === 'number',
            )
            .slice(0, 5)
        : fallbackTop.slice(0, 5).map((r) => ({ module: r.key, count: r.count })),
    };
  } catch {
    return {
      summary: '',
      anomalies: [],
      topModules: fallbackTop.slice(0, 5).map((r) => ({ module: r.key, count: r.count })),
    };
  }
}

export async function runLogInsightsAnalysis(): Promise<void> {
  if (!env.OPENAI_API_KEY) {
    logger.warn({ msg: 'log-insights skipped', reason: 'no_openai_key' });
    return;
  }

  const to = new Date();
  const from = new Date(to.getTime() - 24 * 60 * 60 * 1000);

  let agg: Aggregates;
  try {
    agg = await aggregateLast24h(from, to);
  } catch (err) {
    logger.warn({ msg: 'log-insights failed', err, stage: 'aggregate' });
    return;
  }

  const { system: systemPrompt, user: userPrompt } = buildPrompt(agg);

  const model = process.env.OPENAI_LOGS_MODEL ?? 'gpt-4o-mini';
  const openai = new OpenAI({ apiKey: env.OPENAI_API_KEY, timeout: 60_000 });

  // Langfuse tracing — null-safe; skips when env vars unset.
  const langfuse = getLangfuse();
  const trace = langfuse?.trace({ name: 'log-insights-nightly', metadata: { from: from.toISOString(), to: to.toISOString() } });
  const generation = trace?.generation({
    name: 'openai.chat.completions',
    model,
    input: [{ role: 'system', content: systemPrompt }, { role: 'user', content: userPrompt }],
  });

  let actual = '';
  try {
    const response = await openai.chat.completions.create({
      model,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
      max_completion_tokens: 800,
      temperature: 0.2,
      response_format: { type: 'json_object' },
    });
    actual = response.choices[0]?.message?.content?.trim() ?? '';
    generation?.end({ output: actual });
  } catch (err) {
    generation?.end({ output: '', level: 'ERROR' });
    logger.warn({ msg: 'log-insights failed', err, stage: 'openai' });
    try {
      await langfuse?.flushAsync();
    } catch {
      // ignore flush errors
    }
    return;
  }

  const analysis = parseAnalysis(actual, agg.app.byModule);

  try {
    await prisma.unified_application_log.create({
      data: {
        module: 'ai-insights',
        actionType: 'nightly-analysis',
        level: 'info',
        metadata: {
          summary: analysis.summary,
          anomalies: analysis.anomalies,
          topModules: analysis.topModules,
          dateRange: { from: from.toISOString(), to: to.toISOString() },
        },
      },
    });
    logger.info(
      { anomalies: analysis.anomalies.length, modules: analysis.topModules.length },
      'log-insights: nightly insight stored',
    );
  } catch (err) {
    logger.warn({ msg: 'log-insights failed', err, stage: 'persist' });
  }

  try {
    await langfuse?.flushAsync();
  } catch {
    // ignore flush errors
  }
}
