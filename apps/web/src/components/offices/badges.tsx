'use client';

// `badges.tsx` — Shared office badge primitives (TypeBadge, CodeBadge,
// StatusBadge, StatusDot). Ported from offices-components.jsx prototype.
// Styles per spec §12.1, §12.5, §12.6.

import { useTranslations } from 'next-intl';
import { Tag } from 'primereact/tag';
import type { OfficeType } from '@/lib/api/office';
import { OFFICE_TYPE_LABELS, TYPE_COLORS } from './office-types';

// ─── TypeBadge ────────────────────────────────────────────────────────────────

export interface TypeBadgeProps {
  typeId: OfficeType;
  /** Use smaller sizing (tree rows). Default: false. */
  small?: boolean;
}

/**
 * Colored pill showing the office type label.
 * Colors per spec §4.2.
 */
export function TypeBadge({ typeId, small = false }: TypeBadgeProps) {
  const label = OFFICE_TYPE_LABELS[typeId] ?? typeId;
  const colors = TYPE_COLORS[typeId] ?? TYPE_COLORS.OTHER;
  return (
    <Tag
      value={label}
      style={{
        backgroundColor: colors.bg,
        color: colors.text,
        fontSize: small ? '10px' : '11px',
        padding: small ? '1px 5px' : '2px 8px',
        fontWeight: 700,
        borderRadius: '12px',
        border: 'none',
      }}
    />
  );
}

// ─── CodeBadge ────────────────────────────────────────────────────────────────

export interface CodeBadgeProps {
  code: string;
}

/**
 * Monospaced pill showing the office code.
 * Style per spec §12.6.
 */
export function CodeBadge({ code }: CodeBadgeProps) {
  return (
    <Tag
      value={code}
      style={{
        fontFamily: 'monospace',
        fontSize: '11px',
        background: '#f1f5f9',
        color: '#475569',
        padding: '1px 6px',
        borderRadius: '4px',
        border: '1px solid #e2e8f0',
        whiteSpace: 'nowrap',
        fontWeight: 400,
      }}
    />
  );
}

// ─── StatusBadge ─────────────────────────────────────────────────────────────

export interface StatusBadgeProps {
  status: boolean;
  deleted?: boolean;
}

/**
 * PrimeReact Tag showing Active / Inactive / Deleted.
 * Uses i18n keys `dashboardPages.offices.statusActive`, `statusInactive`, `statusDeleted`.
 */
export function StatusBadge({ status, deleted = false }: StatusBadgeProps) {
  const t = useTranslations('dashboardPages.offices');
  if (deleted) {
    return <Tag value={t('statusDeleted')} severity="danger" style={{ fontSize: '11px' }} />;
  }
  return (
    <Tag
      value={status ? t('statusActive') : t('statusInactive')}
      severity={status ? 'success' : 'secondary'}
      style={{ fontSize: '11px' }}
    />
  );
}

// ─── StatusDot ────────────────────────────────────────────────────────────────

export interface StatusDotProps {
  status: boolean;
}

/**
 * 7×7 px circle indicator: green when active, grey when inactive.
 * Style per spec §12.5.
 */
export function StatusDot({ status }: StatusDotProps) {
  const t = useTranslations('dashboardPages.offices');
  return (
    <span
      title={status ? t('statusActive') : t('statusInactive')}
      style={{
        display: 'inline-block',
        width: 7,
        height: 7,
        borderRadius: '50%',
        flexShrink: 0,
        background: status ? '#22c55e' : '#d1d5db',
      }}
    />
  );
}
