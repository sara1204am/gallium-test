'use client';

// Dashboard Builder — client AI widget generator.
//
// Wraps the server-safe heuristic (`@ga10/shared`) with an optional real-model
// attempt via `window.claude?.complete()` (present in the prototype sandbox,
// undefined in the real app — the guard makes the call a no-op there). On ANY
// failure (no `window.claude`, network/parse error, invalid output) it falls
// back to the deterministic-enough heuristic. The result is always a normalized,
// schema-valid `AiWidgetSpec`.
//
// This is the modal's PRIMARY generation path. The `/api/dashboards/ai-widget`
// route exists as a server-side parity/robustness fallback (see
// `generateAiWidget` in `lib/api/dashboard.ts`).

import {
  extractJson,
  heuristicSpec,
  normalizeSpec,
  type AiWidgetSpec,
  type AiWidgetViz,
} from '@ga10/shared';

/** Optional model bridge injected by the prototype sandbox (absent in prod). */
interface ClaudeBridge {
  complete?: (prompt: string) => Promise<string> | string;
}

declare global {
  interface Window {
    claude?: ClaudeBridge;
  }
}

const VIZ_GUIDE: Record<Exclude<AiWidgetViz, 'auto'>, string> = {
  metric: 'a single headline number (KPI) with a trend percentage and an 8-point sparkline',
  bar: 'a bar chart comparing categories (labels + values)',
  line: 'a line chart showing a value over time (labels + values)',
  pie: 'a pie/donut chart showing a breakdown of parts (labels + values)',
  list: 'a list/table of 4-6 rows',
};

/** Build the instruction prompt for the real-model attempt (prototype copy). */
function buildInstructions(prompt: string, forced: Exclude<AiWidgetViz, 'auto'> | null): string {
  return [
    'You design dashboard widgets for a humanitarian case-management app.',
    'Available data domains: beneficiaries, documents, forms, library resources, offices, activity.',
    'Respond with ONLY a JSON object (no markdown, no prose) matching this shape:',
    '{"title":string,"subtitle"?:string,"viz":"metric"|"bar"|"line"|"pie"|"list","icon":string (primeicons name e.g. "pi-chart-bar"),"tone":"blue"|"violet"|"amber"|"green"|"red"|"cyan","value"?:string,"trend"?:number,"spark"?:number[8],"labels"?:string[],"values"?:number[],"rows"?:{"title":string,"sub"?:string,"meta"?:string,"pill"?:"active"|"pending"|"inactive"|"overdue"|"review","icon"?:string}[]}',
    'Use realistic numbers. metric => value + trend(percent) + 8-point spark. bar/line/pie => labels + values. list => 4-6 rows.',
    forced
      ? `The widget MUST use "viz":"${forced}" — render it as ${VIZ_GUIDE[forced]}. Include exactly the fields that visualization needs.`
      : 'Pick the visualization that best fits the request.',
    `User request: ${prompt}`,
    'JSON:',
  ].join('\n');
}

export interface GenerateWidgetSpecInput {
  prompt: string;
  /** Visualization to force, or `auto` to let the generator choose. */
  viz: AiWidgetViz;
}

/**
 * Generate a widget spec for the AI modal. Tries `window.claude.complete()`
 * first (guarded — undefined in the real app), then falls back to the heuristic.
 * Always resolves to a valid, normalized {@link AiWidgetSpec}.
 */
export async function generateWidgetSpec({ prompt, viz }: GenerateWidgetSpecInput): Promise<AiWidgetSpec> {
  const forced = viz && viz !== 'auto' ? viz : null;

  const bridge = typeof window !== 'undefined' ? window.claude : undefined;
  if (bridge && typeof bridge.complete === 'function') {
    try {
      const res = await bridge.complete(buildInstructions(prompt, forced));
      const parsed = JSON.parse(extractJson(res)) as Record<string, unknown>;
      if (forced) parsed.viz = forced;
      return normalizeSpec(parsed, prompt);
    } catch {
      /* fall through to the heuristic */
    }
  }

  // Simulate latency so the "generating" pulse is visible (prototype parity).
  await new Promise((resolve) => setTimeout(resolve, 850 + Math.random() * 650));
  return heuristicSpec(prompt, forced ?? 'auto');
}
