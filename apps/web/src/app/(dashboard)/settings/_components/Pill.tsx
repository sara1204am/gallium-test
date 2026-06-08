import type { ReactNode } from 'react';

export type PillTone = 'neutral' | 'info' | 'success' | 'warn' | 'danger';

const TONE_VAR: Record<PillTone, string> = {
  neutral: 'var(--color-muted)',
  info: 'var(--color-info)',
  success: 'var(--color-success)',
  warn: 'var(--color-warning)',
  danger: 'var(--color-danger)',
};

/**
 * Soft status/label pill — light tinted background + same-colored text, pill
 * shaped. Mirrors the prototype's `StatusPill`/`Badge` (subtle, not the heavy
 * filled PrimeReact Tag). Optional leading dot or PrimeIcon.
 */
export function Pill({
  tone = 'neutral',
  label,
  dot = false,
  icon,
}: {
  tone?: PillTone;
  label: ReactNode;
  /** Show a small colored dot before the label (used for statuses). */
  dot?: boolean;
  /** PrimeIcons class, e.g. 'pi pi-verified'. */
  icon?: string;
}) {
  const color = TONE_VAR[tone];
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium"
      style={{
        color,
        backgroundColor: `color-mix(in srgb, ${color} 14%, transparent)`,
      }}
    >
      {dot && (
        <span
          aria-hidden="true"
          className="inline-block h-1.5 w-1.5 rounded-full"
          style={{ backgroundColor: color }}
        />
      )}
      {icon && <i className={`${icon} text-[0.7rem]`} aria-hidden="true" />}
      {label}
    </span>
  );
}
