// Dashboard Builder — pure AI heuristic + spec normalization.
//
// Server- AND client-safe: NO DOM access, NO `window`, NO React. The client
// wrapper (`apps/web/src/lib/dashboard/ai-heuristic.ts`) layers a
// `window.claude?.complete()` attempt on top of this; the server route
// (`/api/dashboards/ai-widget`) calls `generateHeuristicSpec` directly as its
// fallback generator. Ported from the prototype `ai.jsx` (`normalizeSpec`,
// `heuristicSpec`, `clampNums`) and clamped through `aiSpecSchema`.
//
// `normalizeSpec` mirrors the prototype clamps EXACTLY (titles ≤ 60 chars,
// subtitle ≤ 50, list rows ≤ 6, labels/values ≤ 8) and then runs the result
// through `aiSpecSchema` as a final guard, so any spec this module returns is a
// valid `AiWidgetSpec`.

import { aiSpecSchema } from '../schemas/dashboard';
import type { AiWidgetSpec, ListRow, WidgetTone } from '../types/dashboard';

/** The visualization choices the AI request accepts (`auto` lets us pick). */
export type AiWidgetViz = 'auto' | 'metric' | 'bar' | 'line' | 'pie' | 'list';

const TONES: WidgetTone[] = ['blue', 'violet', 'amber', 'green', 'red', 'cyan'];
const VIZ_VALUES = ['metric', 'bar', 'line', 'pie', 'list'] as const;
const PILL_VALUES = ['active', 'pending', 'inactive', 'overdue', 'review'];

/** Coerce + clamp an unknown numeric series to non-negative rounded ints. */
function clampNums(arr: unknown, n: number): number[] | null {
  const list = Array.isArray(arr) ? arr : [];
  const out = list.map((x) => Math.max(0, Math.round(Number(x) || 0)));
  return out.length ? out.slice(0, n || 8) : null;
}

/** A loosely-typed candidate spec (model output or heuristic draft). */
type SpecDraft = Partial<Record<keyof AiWidgetSpec, unknown>> & {
  prompt?: unknown;
};

/**
 * Normalize + clamp a raw/partial spec into a valid {@link AiWidgetSpec}.
 * Mirrors the prototype `normalizeSpec` then validates with `aiSpecSchema`.
 */
export function normalizeSpec(raw: SpecDraft, prompt?: string): AiWidgetSpec {
  const s = raw ?? {};
  const viz = (VIZ_VALUES as readonly string[]).includes(s.viz as string)
    ? (s.viz as AiWidgetSpec['viz'])
    : 'metric';

  const tone: WidgetTone = TONES.includes(s.tone as WidgetTone)
    ? (s.tone as WidgetTone)
    : 'blue';

  const icon =
    typeof s.icon === 'string' && s.icon.startsWith('pi-') ? s.icon : 'pi-bolt';

  const spec: AiWidgetSpec = {
    title: String(s.title ?? prompt ?? 'Custom widget').slice(0, 60),
    viz,
    icon,
    tone,
    ...(s.subtitle ? { subtitle: String(s.subtitle).slice(0, 50) } : {}),
  };

  if (viz === 'metric') {
    spec.value = s.value != null ? String(s.value) : '—';
    spec.trend =
      typeof s.trend === 'number' ? Math.max(-99, Math.min(99, s.trend)) : 0;
    spec.spark = clampNums(s.spark, 8) ?? [4, 5, 4, 6, 7, 6, 8, 9];
  } else if (viz === 'list') {
    const rawRows = Array.isArray(s.rows) ? s.rows : [];
    const rows: ListRow[] = rawRows.slice(0, 6).map((r) => {
      const row = (r ?? {}) as Record<string, unknown>;
      const rowIcon =
        typeof row.icon === 'string' && row.icon.startsWith('pi-')
          ? row.icon
          : 'pi-circle-fill';
      const out: ListRow = {
        title: String(row.title ?? 'Item').slice(0, 48),
        icon: rowIcon,
        tone: TONES.includes(row.tone as WidgetTone)
          ? (row.tone as WidgetTone)
          : tone,
      };
      if (row.sub) out.sub = String(row.sub).slice(0, 48);
      if (row.meta) out.meta = String(row.meta).slice(0, 24);
      if (PILL_VALUES.includes(row.pill as string)) out.pill = String(row.pill);
      return out;
    });
    spec.rows = rows.length
      ? rows
      : [{ title: 'No results', sub: 'Try a different prompt', icon: 'pi-inbox' }];
  } else {
    const labels = (Array.isArray(s.labels) ? s.labels : ['A', 'B', 'C'])
      .slice(0, 8)
      .map((x) => String(x).slice(0, 14));
    const values = clampNums(s.values, labels.length) ?? labels.map(() => 10 + Math.round(Math.random() * 90));
    while (values.length < labels.length) values.push(0);
    spec.labels = labels;
    spec.values = values.slice(0, labels.length);
  }

  // Final guard: clamp through the schema (drops anything out of contract).
  return aiSpecSchema.parse(spec);
}

function rnd(a: number, b: number): number {
  return a + Math.round(Math.random() * (b - a));
}

/**
 * The keyword-driven heuristic generator (prototype `heuristicSpec`). Picks a
 * visualization from the prompt (unless `forceViz` pins it) and fabricates
 * plausible data. Always returns a normalized, schema-valid spec.
 */
export function heuristicSpec(prompt: string, forceViz?: AiWidgetViz): AiWidgetSpec {
  const p = (prompt || '').toLowerCase();
  const has = (...k: string[]): boolean => k.some((x) => p.includes(x));
  const offices = ['HQ', 'North', 'South'];

  let viz: AiWidgetSpec['viz'] = 'metric';
  if (forceViz && forceViz !== 'auto') {
    viz = forceViz;
  } else if (
    has('trend', 'over time', 'per day', 'per week', 'weekly', 'daily', 'last 7', 'last 30', 'growth', 'history')
  ) {
    viz = 'line';
  } else if (
    has('by office', 'by status', 'by category', 'compare', 'across', 'breakdown', 'distribution', 'per office')
  ) {
    viz = has('status', 'share', 'proportion', 'distribution') ? 'pie' : 'bar';
  } else if (has('list', 'recent', 'top ', 'needing', 'pending', 'overdue', 'upcoming', 'who ', 'which ')) {
    viz = 'list';
  } else if (has('rate', 'average', 'avg', 'total', 'count', 'number of', 'how many', '%', 'percent')) {
    viz = 'metric';
  }

  const tone: WidgetTone = has('document', 'file')
    ? 'violet'
    : has('form')
      ? 'amber'
      : has('library', 'resource')
        ? 'cyan'
        : has('overdue', 'alert', 'risk')
          ? 'red'
          : has('complete', 'resolved', 'rate')
            ? 'green'
            : 'blue';

  const icon = has('document', 'file')
    ? 'pi-folder'
    : has('form')
      ? 'pi-check-square'
      : has('library')
        ? 'pi-book'
        : has('office')
          ? 'pi-building'
          : has('time', 'days', 'resolution')
            ? 'pi-clock'
            : has('beneficiar')
              ? 'pi-users'
              : 'pi-chart-bar';

  const title = (prompt || 'Custom widget').replace(/\s+/g, ' ').trim();

  if (viz === 'metric') {
    const pct = has('rate', 'percent', '%', 'completion');
    const days = has('time', 'days', 'resolution');
    const value = pct
      ? `${rnd(58, 94)}%`
      : days
        ? `${(rnd(40, 90) / 10).toFixed(1)} days`
        : rnd(120, 9800).toLocaleString();
    const up = !has('overdue', 'wait', 'time', 'resolution', 'unread', 'risk');
    const spark = Array.from({ length: 8 }, (_, i) =>
      40 + i * (up ? rnd(1, 5) : -rnd(1, 4)) + rnd(-3, 3),
    );
    return normalizeSpec(
      { title, viz, icon, tone, value, trend: (up ? 1 : -1) * rnd(2, 14), spark: spark.map((x) => Math.max(5, x)) },
      prompt,
    );
  }

  if (viz === 'list') {
    const names = ['María González', 'Ahmed Khalil', 'Sofia Rossi', "Liam O'Connor", 'Fatima Bensaid', 'Noah Schmidt'];
    const pills = ['pending', 'review', 'overdue', 'active'];
    const rows = names.slice(0, 5).map((n, i) => ({
      title: n,
      sub: `BNF-1042${8 - i} · ${offices[i % 3]}`,
      meta: `${rnd(1, 6)} days`,
      pill: pills[i % pills.length],
      icon: 'pi-user',
      tone,
    }));
    return normalizeSpec({ title, viz, icon: 'pi-user-plus', tone, rows }, prompt);
  }

  if (viz === 'pie') {
    return normalizeSpec(
      {
        title,
        viz,
        icon: 'pi-chart-pie',
        tone,
        labels: ['Active', 'Pending', 'In review', 'Inactive'],
        values: [rnd(2000, 4000), rnd(400, 900), rnd(200, 600), rnd(150, 400)],
      },
      prompt,
    );
  }

  // bar | line
  const labels = has('category', 'type') ? ['Intake', 'Consent', 'Medical', 'Plan'] : offices;
  return normalizeSpec(
    { title, viz, icon, tone, labels, values: labels.map(() => rnd(4, 60)) },
    prompt,
  );
}

/** Extract the first balanced `{...}` JSON object from arbitrary model text. */
export function extractJson(txt: string | null | undefined): string {
  if (!txt) return '{}';
  const a = txt.indexOf('{');
  const b = txt.lastIndexOf('}');
  return a >= 0 && b > a ? txt.slice(a, b + 1) : '{}';
}

/**
 * Server-safe fallback generator: the heuristic, returned as a normalized
 * schema-valid spec. The `/api/dashboards/ai-widget` route calls this directly.
 */
export function generateHeuristicSpec(prompt: string, widgetType: AiWidgetViz): AiWidgetSpec {
  return heuristicSpec(prompt, widgetType);
}
