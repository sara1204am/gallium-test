import { z } from 'zod';
import type { CanvasState } from '@ga10/shared';
import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { consumeRateLimit } from '@/server/http/rate-limit';
import { redis } from '@/server/redis';
import { llm } from '@/server/ai/client';
import { systemPrompt, userPrompt, outputSchema } from '@/server/ai/prompts/reports-copilot';
import { applyCanvasOps } from '@/server/reports/copilot/canvas-ops';
import { summarizeCanvas } from '@/server/reports/copilot/canvas-summary';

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
    const user = userPrompt({ command: body.command, canvasSummary: summarizeCanvas(canvas), language: body.language });
    const completion = await llm().complete({ system: systemPrompt, user, json: true, maxTokens: 1500 });

    const raw = completion.text.trim()
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```\s*$/i, '');

    const { ops } = outputSchema.parse(JSON.parse(raw));

    // Apply deterministically over the CURRENT canvas — untouched elements are
    // preserved (no full regeneration). Unknown ids are skipped, not fatal.
    const result = applyCanvasOps(canvas, ops);

    return json({ canvasState: result.canvas, applied: result.applied, skipped: result.skipped });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Copilot command failed';
    return error(500, 'copilot_failed', msg);
  }
}, { csrf: false, roles: [] });
