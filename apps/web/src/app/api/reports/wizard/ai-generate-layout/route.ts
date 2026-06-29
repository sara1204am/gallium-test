import { z } from 'zod';
import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { consumeRateLimit } from '@/server/http/rate-limit';
import { redis } from '@/server/redis';
import { cachedComplete } from '@/server/ai/reports-ai-cache';
import { systemPrompt, userPrompt, outputSchema } from '@/server/ai/prompts/wizard-layout-generate';
import { buildCanvasFromSpec, type AutoLayoutColumn } from '@/server/reports/layout/auto-layout';
import { describeSpec } from '@/server/reports/layout/describe-spec';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Business "style" presets → a professional primaryColor. Detailed color tuning
// stays in the designer; the wizard only offers these few intents.
const STYLE_COLOR: Record<'professional' | 'corporate' | 'modern', string> = {
  professional: '#4f46e5',
  corporate: '#1d4ed8',
  modern: '#0d9488',
};

const bodySchema = z.object({
  name: z.string().min(1).max(200),
  description: z.string().max(500).optional(),
  rowMode: z.enum(['single', 'multiple']),
  columns: z.array(z.object({
    key: z.string().min(1),
    label: z.string().min(1),
    type: z.enum(['text', 'number', 'date', 'currency', 'boolean']),
    // Calculated columns carry an expression evaluated per row at render time.
    isCalculated: z.boolean().optional(),
    expression: z.string().optional(),
  })).min(1).max(40),
  // A few real rows: drives chart heuristics + proportional column widths. Capped
  // server-side to bound prompt size.
  sampleData: z.array(z.record(z.unknown())).max(50).optional(),
  // ── User preferences (all optional; absent = fully automatic) ──────────────────
  goal: z.enum(['analyze', 'indicators', 'formal', 'detail']).optional(),
  highlight: z.string().max(500).optional(),
  orientation: z.enum(['portrait', 'landscape']).optional(),
  visualize: z.enum(['tables', 'charts', 'both', 'auto']).optional(),
  kpiCount: z.coerce.number().int().min(0).max(6).optional(),
  tableCount: z.coerce.number().int().min(1).max(3).optional(),
  tableTotals: z.boolean().optional(),
  chartCount: z.coerce.number().int().min(1).max(3).optional(),
  groupBy: z.string().max(100).optional(),
  style: z.enum(['professional', 'corporate', 'modern']).optional(),
  pageSize: z.enum(['A4', 'Letter', 'Legal']).optional(),
  density: z.enum(['comfortable', 'compact']).optional(),
  preferredChart: z.enum(['bar', 'line', 'pie']).optional(),
  maxTableColumns: z.coerce.number().int().min(2).max(12).optional(),
}).strict();

export const POST = withAuth(async ({ req, claims }) => {
  await consumeRateLimit(redis, { name: 'reports:wizard:ai-generate-layout', points: 3, duration: 60 }, claims.sub);

  let body: z.infer<typeof bodySchema>;
  try {
    body = bodySchema.parse(await req.json());
  } catch (e) {
    if (e instanceof z.ZodError) return error(400, 'invalid_body', { issues: e.issues });
    return error(400, 'invalid_json_body');
  }

  try {
    const sampleData = (body.sampleData ?? []).slice(0, 30);
    const user = userPrompt({
      name: body.name,
      description: body.description,
      rowMode: body.rowMode,
      columns: body.columns,
      sampleData,
      goal: body.goal,
      highlight: body.highlight,
      orientation: body.orientation,
      visualize: body.visualize,
      kpiCount: body.kpiCount,
      tableCount: body.tableCount,
      tableTotals: body.tableTotals,
      chartCount: body.chartCount,
      groupBy: body.groupBy,
      preferredChart: body.preferredChart,
      maxTableColumns: body.maxTableColumns,
    });

    const text = await cachedComplete({ feature: 'reports:layout', system: systemPrompt, user, json: true, maxTokens: 2000, log: { userId: claims.sub, officeId: claims.officeIds?.[0] } });

    const raw = text.trim()
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```\s*$/i, '');

    // The AI returns a SEMANTIC spec; validate it, then the deterministic engine
    // computes non-overlapping geometry + proportional column widths (C-AI-1).
    const spec = outputSchema.parse(JSON.parse(raw));

    // Deterministic reinforcement: guarantee the user's explicit advanced choices
    // regardless of what the model emitted.
    // 1) Content type — strip the blocks the user excluded (guarded so we never
    //    end up with an empty spec).
    let blocks = spec.blocks;
    if (body.visualize === 'tables') blocks = blocks.filter((b) => b.type !== 'chart');
    else if (body.visualize === 'charts') blocks = blocks.filter((b) => b.type !== 'table');
    if (body.kpiCount === 0) blocks = blocks.filter((b) => b.type !== 'kpiRow');
    if (blocks.length) spec.blocks = blocks;
    // 2) Style → primary color.
    if (body.style) spec.primaryColor = STYLE_COLOR[body.style];
    // 3) Table grouping / totals.
    if (body.groupBy || body.tableTotals) {
      spec.blocks = spec.blocks.map((b) =>
        b.type === 'table'
          ? {
              ...b,
              ...(body.groupBy ? { groupBy: body.groupBy } : {}),
              ...(body.tableTotals ? { showTotals: true } : {}),
            }
          : b,
      );
    }

    const columns: AutoLayoutColumn[] = body.columns.map((c) => ({
      key: c.key, label: c.label, type: c.type,
      ...(c.isCalculated && c.expression ? { isCalculated: true, expression: c.expression } : {}),
    }));
    const canvas = buildCanvasFromSpec(spec, {
      columns,
      sampleData,
      datasourceId: '__ds__',
      rowMode: body.rowMode,
      orientation: body.orientation,
      pageSize: body.pageSize,
      density: body.density,
    });

    // Structured, i18n-friendly explanation for the post-generation proposal panel.
    const explain = describeSpec(spec, columns);

    return json({ canvas, explain });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'AI layout generation failed';
    return error(500, 'ai_layout_generation_failed', msg);
  }
}, { csrf: false, roles: [] });
