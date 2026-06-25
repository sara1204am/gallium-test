import { z } from 'zod';
import type { CanvasState } from '@ga10/shared';
import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { consumeRateLimit } from '@/server/http/rate-limit';
import { redis } from '@/server/redis';
import { llm } from '@/server/ai/client';
import { systemPrompt, userPrompt } from '@/server/ai/prompts/reports-copilot';
import { applyCanvasOps, canvasOpSchema, type CanvasOp } from '@/server/reports/copilot/canvas-ops';
import { summarizeCanvas } from '@/server/reports/copilot/canvas-summary';
import { computeImpact } from '@/lib/reports/ai-impact';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Minimal structural validation of the incoming canvas (enough to summarize/apply
// safely without crashing on a malformed body). Elements are passed through.
const canvasSchema = z.object({
  schemaVersion: z.literal(1),
  pages: z.array(z.object({ id: z.string(), elements: z.array(z.unknown()) }).passthrough()).min(1),
  selectedPageId: z.string().nullable(),
  selectedElementIds: z.array(z.string()),
}).passthrough();

const bodySchema = z.object({
  command: z.string().min(1).max(500),
  canvasState: canvasSchema,
  language: z.string().max(10).optional(),
  // Scope: 'element' restricts edits to the selected element(s); 'page' = whole template.
  scope: z.enum(['page', 'element']).optional(),
  selectedElementIds: z.array(z.string()).max(50).optional(),
}).strict();

export const POST = withAuth(async ({ req, claims }) => {
  await consumeRateLimit(redis, { name: 'reports:designer:copilot', points: 10, duration: 60 }, claims.sub);

  let body: z.infer<typeof bodySchema>;
  try {
    body = bodySchema.parse(await req.json());
  } catch (e) {
    if (e instanceof z.ZodError) return error(400, 'invalid_body', { issues: e.issues });
    return error(400, 'invalid_json_body');
  }

  const canvas = body.canvasState as unknown as CanvasState;

  try {
    const user = userPrompt({ command: body.command, canvasSummary: summarizeCanvas(canvas), language: body.language, scope: body.scope, selectedElementIds: body.selectedElementIds });
    const completion = await llm().complete({ system: systemPrompt, user, json: true, maxTokens: 2500 });

    const raw = completion.text.trim()
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```\s*$/i, '');

    // Tolerant parse: salvage the first {...} block if the model wrapped the JSON
    // in prose, then validate EACH op on its own so one malformed op (extra keys,
    // a bad type) doesn't sink the whole command — it's skipped and reported.
    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(raw);
    } catch {
      const block = raw.match(/\{[\s\S]*\}/);
      if (!block) return error(502, 'ai_invalid_json');
      parsedJson = JSON.parse(block[0]);
    }
    const rawOps = Array.isArray((parsedJson as { ops?: unknown })?.ops)
      ? ((parsedJson as { ops: unknown[] }).ops)
      : [];

    const ops: CanvasOp[] = [];
    const parseSkipped: Array<{ op: string; id?: string; reason: string }> = [];
    for (const r of rawOps) {
      const p = canvasOpSchema.safeParse(r);
      if (p.success) ops.push(p.data);
      else parseSkipped.push({ op: String((r as { op?: unknown })?.op ?? 'unknown'), reason: 'invalid_op' });
    }

    // Element scope: keep only edits/removes that target the selected element(s);
    // anything else (adds, theme, or edits to other elements) is out of scope.
    let scopedOps = ops;
    if (body.scope === 'element') {
      const allowed = new Set(body.selectedElementIds ?? []);
      scopedOps = [];
      for (const op of ops) {
        if ((op.op === 'update' || op.op === 'remove') && allowed.has(op.id)) scopedOps.push(op);
        else parseSkipped.push({ op: op.op, ...('id' in op ? { id: op.id } : {}), reason: 'out_of_scope' });
      }
    }

    // Apply deterministically over the CURRENT canvas — untouched elements are
    // preserved (no full regeneration). Unknown ids are skipped, not fatal.
    const result = applyCanvasOps(canvas, scopedOps);

    return json({
      canvasState: result.canvas,
      applied: result.applied,
      skipped: [...result.skipped, ...parseSkipped],
      // Readable preview of what the command does + its impact level, so the
      // client can show a proposal and gate by impact before applying.
      changes: result.changes,
      impact: computeImpact(result.changes),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Copilot command failed';
    return error(500, 'copilot_failed', msg);
  }
}, { csrf: false, roles: [] });
