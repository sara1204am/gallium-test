'use client';

// Dashboard Builder — shared widget primitives (tone styling, status pill,
// sparkline). Ported from the prototype `toneStyle` / `StatusTag` / `Spark`
// (tmp/dashboard/dashboard/widgets.jsx). Reused by the KPI, list, and custom
// renderers.

import type { CSSProperties } from 'react';
import { Tag } from 'primereact/tag';

import { WIDGET_TONES, type WidgetTone } from '@ga10/shared';

/** Status-pill → tone mapping (mirrors the prototype STATUS map). */
export const STATUS_PILL: Record<string, { label: string; pill: string }> = {
  active: { label: 'Active', pill: 'green' },
  pending: { label: 'Pending', pill: 'amber' },
  inactive: { label: 'Inactive', pill: 'gray' },
  overdue: { label: 'Overdue', pill: 'red' },
  review: { label: 'In review', pill: 'blue' },
};

/** Icon-background style for a tone (bg + fg). Falls back to `blue`. */
export function toneStyle(tone?: WidgetTone | string): CSSProperties {
  const t = WIDGET_TONES[(tone as WidgetTone) ?? 'blue'] ?? WIDGET_TONES.blue;
  return { background: t.bg, color: t.fg };
}

/** Foreground accent color for a tone. */
export function toneFg(tone?: WidgetTone | string): string {
  const t = WIDGET_TONES[(tone as WidgetTone) ?? 'blue'] ?? WIDGET_TONES.blue;
  return t.fg;
}

/** Status pill rendered as a Gallium-styled PrimeReact Tag. */
export function StatusTag({
  status,
}: {
  status: { label: string; pill: string } | null | undefined;
}): React.JSX.Element | null {
  if (!status) return null;
  return <Tag value={status.label} rounded className={`gtag gtag-${status.pill}`} />;
}

/** Resolve a row `pill` value to a status descriptor (key or literal). */
export function resolvePill(
  pill: string | undefined,
): { label: string; pill: string } | null {
  if (!pill) return null;
  return STATUS_PILL[pill] ?? { label: pill, pill: 'gray' };
}

/** Tiny inline-SVG sparkline (area + stroke). */
export function Spark({
  data,
  color,
}: {
  data: number[];
  color: string;
}): React.JSX.Element {
  const w = 120;
  const h = 34;
  const max = Math.max(...data);
  const min = Math.min(...data);
  const rng = max - min || 1;
  const pts = data.map((v, i) => {
    const x = (i / (data.length - 1)) * w;
    const y = h - ((v - min) / rng) * (h - 4) - 2;
    return [x, y] as const;
  });
  const d = pts
    .map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`)
    .join(' ');
  const area = `${d} L${w} ${h} L0 ${h} Z`;
  const id = `sg${Math.round((data[0] ?? 0) * 97 + data.length)}`;
  return (
    <svg
      className="kpi__spark"
      width="100%"
      height={34}
      viewBox={`0 0 ${w} ${h}`}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={id} x1={0} y1={0} x2={0} y2={1}>
          <stop offset="0%" stopColor={color} stopOpacity={0.22} />
          <stop offset="100%" stopColor={color} stopOpacity={0} />
        </linearGradient>
      </defs>
      <path d={area} fill={`url(#${id})`} />
      <path
        d={d}
        fill="none"
        stroke={color}
        strokeWidth={2}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  );
}
