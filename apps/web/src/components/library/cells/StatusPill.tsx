'use client';

// StatusPill — published / draft / archived pill per tmp/library/library-table.jsx.
// The semantic status colors (green / amber / grey) are intentional design values,
// always paired with a translated text label + `title` (a11y: color not sole signal).

import { useTranslations } from 'next-intl';
import type { LibraryStatus } from '@/lib/api/library';

export interface StatusPillProps {
  status: LibraryStatus;
}

const STATUS_COLORS: Record<LibraryStatus, { bg: string; color: string; dot: string }> = {
  published: { bg: '#f0fdf4', color: '#15803d', dot: '#16a34a' },
  draft: { bg: '#fffbeb', color: '#b45309', dot: '#f59e0b' },
  archived: { bg: '#f8fafc', color: '#64748b', dot: '#94a3b8' },
};

export function StatusPill({ status }: StatusPillProps) {
  const t = useTranslations('dashboardPages');
  const s = STATUS_COLORS[status] ?? STATUS_COLORS.archived;
  const label = t(`library.status.${status}`);
  return (
    <span
      title={label}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 5,
        padding: '3px 8px',
        borderRadius: 12,
        background: s.bg,
        color: s.color,
        fontSize: 11,
        fontWeight: 700,
        textTransform: 'uppercase',
        letterSpacing: '.04em',
        whiteSpace: 'nowrap',
      }}
    >
      <span
        aria-hidden="true"
        style={{ width: 5, height: 5, borderRadius: '50%', background: s.dot }}
      />
      {label}
    </span>
  );
}
