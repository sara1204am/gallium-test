'use client';

// Form Engine — StatusBadge (spec §11).
//
// Lifecycle pill with a color dot. Renders the authoring lifecycle status of a
// workbench form (uploaded → analyzing → analyzed → ready → approved) plus a
// generic `draft`/neutral fallback. Colors come from the status table in spec
// §1, declared as CSS variables in `form-engine.css`.
//
// Presentational only: takes a status, looks up the translated label via
// `formEngine.status.*`, and renders a `.fe-status-badge` span. Unknown values
// fall back to the neutral style + the raw value as label.

import { useTranslations } from 'next-intl';
import type { WorkbenchFormStatus } from '@ga10/shared';

/** The lifecycle statuses plus the generic `draft` fallback the badge accepts. */
export type StatusBadgeStatus = WorkbenchFormStatus | 'draft' | (string & {});

/** Map a status to its CSS modifier + whether a translation key exists. */
const STATUS_CLASS: Record<string, string> = {
  uploaded: 'is-uploaded',
  analyzing: 'is-analyzing',
  analyzed: 'is-analyzed',
  ready: 'is-ready',
  approved: 'is-approved',
  draft: '', // neutral (no modifier → default styling)
};

const TRANSLATED = new Set([
  'uploaded',
  'analyzing',
  'analyzed',
  'ready',
  'approved',
  'draft',
]);

export interface StatusBadgeProps {
  status: StatusBadgeStatus;
  /** Hide the leading color dot. */
  hideDot?: boolean;
  className?: string;
}

export function StatusBadge({ status, hideDot, className }: StatusBadgeProps) {
  const t = useTranslations('formEngine.status');
  const key = String(status);
  const modifier = STATUS_CLASS[key] ?? '';
  // `draft` is not in the wire status union; translate the known set, otherwise
  // show the raw value (capitalised) so a new server status never renders blank.
  const label = TRANSLATED.has(key)
    ? t(key)
    : key.charAt(0).toUpperCase() + key.slice(1);

  return (
    <span
      className={['fe-status-badge', modifier, className]
        .filter(Boolean)
        .join(' ')}
    >
      {!hideDot && <span className="fe-status-dot" aria-hidden />}
      {label}
    </span>
  );
}
