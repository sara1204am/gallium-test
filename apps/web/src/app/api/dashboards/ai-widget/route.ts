// POST /api/dashboards/ai-widget — generate an AI custom-widget spec.
//
// Body validated by `aiWidgetRequestSchema` ({ prompt, widgetType }). This is a
// robustness/parity FALLBACK: the modal's primary generation path is the client
// `generateWidgetSpec` (which tries `window.claude` first). Here we run the pure
// server-safe heuristic (`generateHeuristicSpec`, no DOM deps) and return the
// `aiSpecSchema`-validated spec as `{ spec }`.
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { aiWidgetRequestSchema, generateHeuristicSpec } from '@ga10/shared';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth(async ({ req }) => {
  const raw = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });
  const { prompt, widgetType } = aiWidgetRequestSchema.parse(raw);

  // `generateHeuristicSpec` returns an `aiSpecSchema`-validated spec.
  const spec = generateHeuristicSpec(prompt, widgetType);
  return json({ spec });
});
