import { z } from 'zod';
import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { consumeRateLimit } from '@/server/http/rate-limit';
import { redis } from '@/server/redis';
import { cachedComplete } from '@/server/ai/reports-ai-cache';
import { systemPrompt, userPrompt, outputSchema } from '@/server/ai/prompts/wizard-layout-generate';
import { buildCanvasFromSpec, type AutoLayoutColumn } from '@/server/reports/layout/auto-layout';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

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
    });

    const text = await cachedComplete({ feature: 'reports:layout', system: systemPrompt, user, json: true, maxTokens: 2000, log: { userId: claims.sub, officeId: claims.officeIds?.[0] } });

    const raw = text.trim()
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```\s*$/i, '');

    // The AI returns a SEMANTIC spec; validate it, then the deterministic engine
    // computes non-overlapping geometry + proportional column widths (C-AI-1).
    const spec = outputSchema.parse(JSON.parse(raw));

    const columns: AutoLayoutColumn[] = body.columns.map((c) => ({
      key: c.key, label: c.label, type: c.type,
      ...(c.isCalculated && c.expression ? { isCalculated: true, expression: c.expression } : {}),
    }));
    const canvas = buildCanvasFromSpec(spec, {
      columns,
      sampleData,
      datasourceId: '__ds__',
      rowMode: body.rowMode,
    });

    return json(canvas);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'AI layout generation failed';
    return error(500, 'ai_layout_generation_failed', msg);
  }
}, { csrf: false, roles: [] });
