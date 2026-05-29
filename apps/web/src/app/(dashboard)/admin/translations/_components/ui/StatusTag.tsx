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

// Color map copied verbatim from `STATUS_CFG` in tm-components.jsx lines 58–69
// plus IN_PROGRESS (sync state shown in versions table — same palette as
// PENDING per the prototype's syncStatus rendering in tm-screen4.jsx).
const STATUS_CFG: Record<
  StatusTagValue,
  { bg: string; text: string; border: string }
> = {
  Complete:   { bg: '#ecfdf5', text: '#15803d', border: '#bbf7d0' },
  Incomplete: { bg: '#fffbeb', text: '#b45309', border: '#fde68a' },
  Draft:      { bg: '#eff6ff', text: '#1d4ed8', border: '#bfdbfe' },
  Orphaned:   { bg: '#fef2f2', text: '#b91c1c', border: '#fecaca' },
  Shared:     { bg: '#f5f3ff', text: '#6d28d9', border: '#ddd6fe' },
  PUBLISHED:  { bg: '#ecfdf5', text: '#15803d', border: '#bbf7d0' },
  DRAFT:      { bg: '#eff6ff', text: '#1d4ed8', border: '#bfdbfe' },
  COMPLETED:  { bg: '#ecfdf5', text: '#15803d', border: '#bbf7d0' },
  FAILED:     { bg: '#fef2f2', text: '#b91c1c', border: '#fecaca' },
  PENDING:    { bg: '#f9fafb', text: '#6b7280', border: '#e5e7eb' },
  IN_PROGRESS:{ bg: '#f9fafb', text: '#6b7280', border: '#e5e7eb' },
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
    gap: 4,
    padding: small ? '1px 6px' : '2px 8px',
    borderRadius: 4,
    fontSize: small ? 10 : 11,
    fontWeight: 600,
    letterSpacing: '0.03em',
    textTransform: 'uppercase',
    background: cfg.bg,
    color: cfg.text,
    border: `1px solid ${cfg.border}`,
    whiteSpace: 'nowrap',
    fontFamily: 'var(--tm-font)',
  };
  return <span style={style}>{status}</span>;
}
