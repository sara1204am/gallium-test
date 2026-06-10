import type { CSSProperties } from 'react';

export type StatusTagValue =
  | 'Complete'
  | 'Incomplete'
  | 'Draft'
  | 'Orphaned'
  | 'Shared'
  | 'PUBLISHED'
  | 'DRAFT'
  | 'FAILED'
  | 'COMPLETED'
  | 'PENDING'
  | 'IN_PROGRESS';

// Token-based palette + label, aligned to the prototype `StatusTag` (ui.jsx
// lines 86–108): a rounded pill (radius 99) with a 6px leading dot in the
// status colour. Same colour means the same thing everywhere (spec §3.5.3):
//   complete/published  → success
//   incomplete/draft    → warning
//   orphaned            → text-2 on border-light
//   needsReview/shared  → ai (shared is being removed; kept for back-compat)
//   failed              → danger
//   pending/in-progress → text-2 on border-light (sync states in Versions)
const STATUS_CFG: Record<StatusTagValue, { c: string; bg: string; label: string }> = {
  Complete: { c: 'var(--tm-success)', bg: 'var(--tm-success-light)', label: 'Complete' },
  Incomplete: { c: 'var(--tm-warning)', bg: 'var(--tm-warning-light)', label: 'Incomplete' },
  Draft: { c: 'var(--tm-warning)', bg: 'var(--tm-warning-light)', label: 'Draft' },
  Orphaned: { c: 'var(--tm-text-2)', bg: 'var(--tm-border-light)', label: 'Orphaned' },
  Shared: { c: 'var(--tm-ai)', bg: 'var(--tm-ai-light)', label: 'Shared' },
  PUBLISHED: { c: 'var(--tm-success)', bg: 'var(--tm-success-light)', label: 'Published' },
  DRAFT: { c: 'var(--tm-warning)', bg: 'var(--tm-warning-light)', label: 'Draft' },
  COMPLETED: { c: 'var(--tm-success)', bg: 'var(--tm-success-light)', label: 'Completed' },
  FAILED: { c: 'var(--tm-danger)', bg: 'var(--tm-danger-light)', label: 'Failed' },
  PENDING: { c: 'var(--tm-text-2)', bg: 'var(--tm-border-light)', label: 'Pending' },
  IN_PROGRESS: { c: 'var(--tm-text-2)', bg: 'var(--tm-border-light)', label: 'In progress' },
};

export interface StatusTagProps {
  status: StatusTagValue;
  small?: boolean;
}

export function StatusTag({ status, small = false }: StatusTagProps) {
  const cfg = STATUS_CFG[status] ?? STATUS_CFG.Draft;
  const style: CSSProperties = {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 5,
    padding: small ? '2px 8px' : '3px 9px',
    borderRadius: 99,
    fontSize: small ? 11 : 11.5,
    fontWeight: 600,
    letterSpacing: '0.01em',
    background: cfg.bg,
    color: cfg.c,
    whiteSpace: 'nowrap',
    fontFamily: 'var(--tm-font)',
  };
  return (
    <span style={style}>
      <span aria-hidden style={{ width: 6, height: 6, borderRadius: 99, background: cfg.c }} />
      {cfg.label}
    </span>
  );
}
