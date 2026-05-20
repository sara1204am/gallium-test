'use client';

// Form Engine — workbench-form status badge.
//
// Renders the authoring lifecycle status (`uploaded → analyzing → ready →
// approved`) as a colour-coded pill. Colours come from CSS variables so the
// badge respects light/dark themes; text is translated.

import { useTranslations } from 'next-intl';
import type { WorkbenchFormStatus } from '@ga10/shared';

// Inject the pulse keyframes once at module load time.
if (typeof document !== 'undefined' && !document.getElementById('fe-pulse-keyframes')) {
  const style = document.createElement('style');
  style.id = 'fe-pulse-keyframes';
  style.textContent = '@keyframes fe-pulse{0%,100%{opacity:1}50%{opacity:.35}}';
  document.head.appendChild(style);
}

interface FormStatusBadgeProps {
  status: WorkbenchFormStatus;
  /** Render a smaller variant for dense list rows. */
  compact?: boolean;
}

/** Per-status presentation. `pulse` marks the in-progress (analyzing) state. */
const STATUS_STYLE: Record<
  WorkbenchFormStatus,
  { bg: string; fg: string; pulse?: boolean }
> = {
  uploaded: {
    bg: 'color-mix(in srgb, var(--color-muted) 18%, transparent)',
    fg: 'var(--color-muted)',
  },
  analyzing: {
    bg: 'color-mix(in srgb, var(--color-primary) 16%, transparent)',
    fg: 'var(--color-primary)',
    pulse: true,
  },
  ready: {
    bg: 'color-mix(in srgb, var(--color-info, #2563eb) 16%, transparent)',
    fg: 'var(--color-info, #2563eb)',
  },
  approved: {
    bg: 'color-mix(in srgb, var(--color-success, #16a34a) 18%, transparent)',
    fg: 'var(--color-success, #16a34a)',
  },
};

export function FormStatusBadge({ status, compact }: FormStatusBadgeProps) {
  const t = useTranslations('formEngine.status');
  const s = STATUS_STYLE[status];

  return (
    <span
      data-testid="fe-status-badge"
      data-status={status}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 5,
        background: s.bg,
        color: s.fg,
        fontSize: compact ? 10 : 11,
        fontWeight: 600,
        lineHeight: 1.4,
        padding: compact ? '1px 6px' : '2px 8px',
        borderRadius: 999,
        textTransform: 'uppercase',
        letterSpacing: 0.4,
        whiteSpace: 'nowrap',
      }}
    >
      <span
        aria-hidden
        style={{
          width: 6,
          height: 6,
          borderRadius: '50%',
          background: 'currentColor',
          animation: s.pulse ? 'fe-pulse 1.4s ease-in-out infinite' : undefined,
        }}
      />
      {t(status)}
    </span>
  );
}
